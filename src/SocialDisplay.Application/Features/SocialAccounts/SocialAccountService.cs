using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.SocialAccounts;

public sealed class SocialAccountService(
    IAppDbContext db,
    ITenantContext tenantContext,
    ITokenProtector tokenProtector,
    IEnumerable<ISocialMediaProvider> providers)
{
    public async Task<IReadOnlyList<SocialAccountDto>> GetAccountsAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        return await db.SocialAccounts
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.CreatedAtUtc)
            .Select(s => new SocialAccountDto(
                s.Id,
                s.Platform,
                s.ExternalAccountId,
                s.Username,
                s.AccountType,
                s.Status,
                s.TokenExpiresAtUtc,
                s.LastSyncedAtUtc,
                s.CreatedAtUtc))
            .ToListAsync(ct);
    }

    public SocialConnectUrlDto GetInstagramConnectUrl()
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var provider = GetProvider(SocialPlatform.Instagram);
        if (!provider.IsConfigured)
        {
            return new SocialConnectUrlDto(
                false,
                null,
                "Instagram AppId/AppSecret are not configured yet. Set Instagram:AppId, Instagram:AppSecret, and Instagram:RedirectUri from a free Meta Developer App, or upload photos/videos directly.");
        }

        var statePayload = $"{businessId:N}:{userId:N}:{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
        var protectedState = Uri.EscapeDataString(tokenProtector.Protect(statePayload));
        return new SocialConnectUrlDto(
            true,
            provider.BuildAuthorizationUrl(protectedState),
            "Connect an Instagram Business or Creator account using official Instagram Login.");
    }

    public async Task<SocialAccountDto> CompleteInstagramCallbackAsync(InstagramOAuthCallbackRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        ValidateOAuthState(request.State, businessId, userId);

        var provider = GetProvider(SocialPlatform.Instagram);
        var tokenResult = await provider.ExchangeCodeAsync(request.Code, ct);

        var existing = await db.SocialAccounts
            .FirstOrDefaultAsync(s =>
                s.BusinessId == businessId &&
                s.Platform == SocialPlatform.Instagram &&
                s.ExternalAccountId == tokenResult.ExternalAccountId, ct);

        if (existing is null)
        {
            existing = new SocialAccount
            {
                BusinessId = businessId,
                Platform = SocialPlatform.Instagram,
                ExternalAccountId = tokenResult.ExternalAccountId,
                Username = tokenResult.Username,
                AccountType = tokenResult.AccountType,
                EncryptedAccessToken = tokenProtector.Protect(tokenResult.AccessToken),
                TokenExpiresAtUtc = tokenResult.ExpiresAtUtc,
                Status = SocialAccountStatus.Connected
            };
            db.SocialAccounts.Add(existing);
        }
        else
        {
            existing.Username = tokenResult.Username;
            existing.AccountType = tokenResult.AccountType;
            existing.EncryptedAccessToken = tokenProtector.Protect(tokenResult.AccessToken);
            existing.TokenExpiresAtUtc = tokenResult.ExpiresAtUtc;
            existing.Status = SocialAccountStatus.Connected;
        }

        AuditHelper.AddAudit(db, businessId, userId, "SocialAccountConnected", nameof(SocialAccount), existing.Id.ToString(),
            $"Connected Instagram @{existing.Username}");

        await db.SaveChangesAsync(ct);

        return new SocialAccountDto(
            existing.Id,
            existing.Platform,
            existing.ExternalAccountId,
            existing.Username,
            existing.AccountType,
            existing.Status,
            existing.TokenExpiresAtUtc,
            existing.LastSyncedAtUtc,
            existing.CreatedAtUtc);
    }

    public async Task<SocialSyncResultDto> SyncAccountMediaAsync(Guid socialAccountId, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var account = await db.SocialAccounts
            .FirstOrDefaultAsync(s => s.Id == socialAccountId && s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Connected social account not found.");

        var provider = GetProvider(account.Platform);
        var rawToken = tokenProtector.Unprotect(account.EncryptedAccessToken);
        var assets = await provider.FetchAccountMediaAsync(rawToken, account.ExternalAccountId, ct);

        var existingSources = await db.MediaSources
            .Include(ms => ms.MediaItems)
            .Where(ms => ms.BusinessId == businessId && ms.SocialAccountId == account.Id && ms.ExternalMediaId != null)
            .ToDictionaryAsync(ms => ms.ExternalMediaId!, ct);

        var imported = 0;
        var updated = 0;
        var unavailable = 0;

        foreach (var asset in assets)
        {
            var isUnavailable = asset.IsMediaUrlOmitted || string.IsNullOrWhiteSpace(asset.MediaUrl);
            if (isUnavailable)
            {
                unavailable++;
            }

            if (!existingSources.TryGetValue(asset.ExternalMediaId, out var source))
            {
                source = new MediaSource
                {
                    BusinessId = businessId,
                    SocialAccountId = account.Id,
                    SourceType = MediaSourceType.InstagramGraphMedia,
                    ExternalMediaId = asset.ExternalMediaId,
                    Permalink = asset.Permalink,
                    OriginalUrl = asset.Permalink,
                    CdnUrl = asset.MediaUrl,
                    CdnUrlExpiresAtUtc = DateTime.UtcNow.AddHours(12),
                    SyncStatus = isUnavailable ? MediaSyncStatus.Unavailable : MediaSyncStatus.Ready,
                    SyncError = isUnavailable
                        ? "Meta omitted the raw media URL (commonly due to licensed/copyrighted music). Upload the video directly to play it cleanly."
                        : null,
                    LastSyncedAtUtc = DateTime.UtcNow
                };

                var item = new MediaItem
                {
                    BusinessId = businessId,
                    MediaSource = source,
                    CreatedByUserId = userId,
                    Title = BuildTitleFromCaption(asset.Caption, asset.IsReel),
                    Caption = asset.Caption,
                    MediaType = asset.MediaType,
                    ThumbnailUrl = asset.ThumbnailUrl,
                    DurationSeconds = asset.MediaType == MediaType.Video ? 30 : 10,
                    HasAudio = asset.MediaType == MediaType.Video,
                    IsActive = !isUnavailable
                };

                db.MediaSources.Add(source);
                db.MediaItems.Add(item);
                imported++;
            }
            else
            {
                source.Permalink = asset.Permalink;
                source.CdnUrl = asset.MediaUrl;
                source.CdnUrlExpiresAtUtc = DateTime.UtcNow.AddHours(12);
                source.SyncStatus = isUnavailable ? MediaSyncStatus.Unavailable : MediaSyncStatus.Ready;
                source.SyncError = isUnavailable
                    ? "Meta omitted the raw media URL (commonly due to licensed/copyrighted music). Upload the video directly to play it cleanly."
                    : null;
                source.LastSyncedAtUtc = DateTime.UtcNow;

                foreach (var item in source.MediaItems)
                {
                    item.ThumbnailUrl = asset.ThumbnailUrl ?? item.ThumbnailUrl;
                    if (isUnavailable)
                    {
                        item.IsActive = false;
                    }
                }

                updated++;
            }
        }

        account.LastSyncedAtUtc = DateTime.UtcNow;
        AuditHelper.AddAudit(db, businessId, userId, "SocialMediaSynced", nameof(SocialAccount), account.Id.ToString(),
            $"Synced @{account.Username}: {imported} imported, {updated} updated, {unavailable} restricted");

        await db.SaveChangesAsync(ct);

        return new SocialSyncResultDto(
            account.Id,
            imported,
            updated,
            unavailable,
            $"Synced {imported} new and {updated} existing items. {unavailable} item(s) had restricted media URLs.");
    }

    public async Task DisconnectAsync(Guid socialAccountId, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var account = await db.SocialAccounts
            .FirstOrDefaultAsync(s => s.Id == socialAccountId && s.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Connected social account not found.");

        account.IsDeleted = true;
        account.DeletedAtUtc = DateTime.UtcNow;
        account.Status = SocialAccountStatus.Disconnected;
        account.EncryptedAccessToken = string.Empty;

        AuditHelper.AddAudit(db, businessId, userId, "SocialAccountDisconnected", nameof(SocialAccount), account.Id.ToString(),
            $"Disconnected Instagram @{account.Username}");

        await db.SaveChangesAsync(ct);
    }

    private ISocialMediaProvider GetProvider(SocialPlatform platform)
        => providers.FirstOrDefault(p => p.Platform == platform)
           ?? throw new ExternalIntegrationException($"Provider '{platform}' is not registered.", 500);

    private void ValidateOAuthState(string rawState, Guid expectedBusinessId, Guid expectedUserId)
    {
        try
        {
            var decrypted = tokenProtector.Unprotect(Uri.UnescapeDataString(rawState));
            var parts = decrypted.Split(':');
            if (parts.Length != 3 ||
                !Guid.TryParseExact(parts[0], "N", out var stateBusinessId) ||
                !Guid.TryParseExact(parts[1], "N", out var stateUserId) ||
                !long.TryParse(parts[2], out var ts))
            {
                throw new ValidationAppException("Invalid OAuth state.");
            }

            if (stateBusinessId != expectedBusinessId || stateUserId != expectedUserId)
            {
                throw new ForbiddenException("OAuth state does not match the active user or business.");
            }

            var issuedAt = DateTimeOffset.FromUnixTimeSeconds(ts);
            if (DateTimeOffset.UtcNow - issuedAt > TimeSpan.FromMinutes(15))
            {
                throw new ValidationAppException("OAuth session expired. Please reconnect again.");
            }
        }
        catch (AppException)
        {
            throw;
        }
        catch
        {
            throw new ValidationAppException("Invalid or tampered OAuth state.");
        }
    }

    private static string BuildTitleFromCaption(string? caption, bool isReel)
    {
        if (string.IsNullOrWhiteSpace(caption))
        {
            return isReel ? "Instagram Reel" : "Instagram Post";
        }

        var singleLine = caption.Replace('\r', ' ').Replace('\n', ' ').Trim();
        return singleLine.Length <= 80 ? singleLine : $"{singleLine[..77]}...";
    }
}
