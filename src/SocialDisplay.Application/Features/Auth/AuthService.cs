using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.Auth;

public sealed class AuthService(
    IAppDbContext db,
    IAuthIdentityGateway identityGateway,
    ITenantContext tenantContext)
{
    private static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(14);

    public async Task<AuthResponse> RegisterAsync(RegisterRequest request, string? ipAddress, CancellationToken ct)
    {
        var user = await identityGateway.CreateUserAsync(request.Email.Trim(), request.Password, request.FullName.Trim(), ct);

        var baseSlug = DomainHelpers.GenerateSlug(request.BusinessName);
        var slugExists = await db.Businesses.IgnoreQueryFilters().AnyAsync(b => b.Slug == baseSlug, ct);
        var slug = slugExists ? $"{baseSlug}-{DomainHelpers.GenerateCode(4).ToLowerInvariant()}" : baseSlug;

        var timeZoneId = string.IsNullOrWhiteSpace(request.TimeZoneId) ? "UTC" : request.TimeZoneId.Trim();
        var business = new Business
        {
            Name = request.BusinessName.Trim(),
            Slug = slug,
            Industry = request.Industry?.Trim(),
            TimeZoneId = timeZoneId
        };

        db.Businesses.Add(business);
        db.BusinessMembers.Add(new BusinessMember
        {
            BusinessId = business.Id,
            UserId = user.Id,
            Role = TenantRole.Owner,
            IsActive = true
        });
        db.Subscriptions.Add(new Subscription
        {
            BusinessId = business.Id,
            PlanCode = "free-starter",
            Status = SubscriptionStatus.Active,
            MaxDisplays = 5,
            MaxStorageMb = 1024
        });
        db.Playlists.Add(new Playlist
        {
            BusinessId = business.Id,
            Name = "Main Ad Wall",
            Description = "Default continuous loop playlist",
            TransitionEffect = TransitionEffect.Fade,
            DefaultItemDurationSeconds = 10,
            LoopEnabled = true,
            IsActive = true
        });

        AuditHelper.AddAudit(db, business.Id, user.Id, "BusinessCreated", nameof(Business), business.Id.ToString(),
            $"Registered business '{business.Name}'", ipAddress);

        await db.SaveChangesAsync(ct);

        return await IssueAuthResponseAsync(user, business.Id, ipAddress, null, ct);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, string? ipAddress, CancellationToken ct)
    {
        var user = await identityGateway.ValidateCredentialsAsync(request.Email.Trim(), request.Password, ct)
            ?? throw new UnauthorizedAppException("Invalid email or password.");

        return await IssueAuthResponseAsync(user, request.BusinessId, ipAddress, null, ct);
    }

    public async Task<AuthResponse> RefreshAsync(string rawRefreshToken, string? ipAddress, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            throw new UnauthorizedAppException("Refresh token is missing.");
        }

        var tokenHash = identityGateway.HashToken(rawRefreshToken);
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct)
            ?? throw new UnauthorizedAppException("Invalid refresh token.");

        if (existing.RevokedAtUtc is not null)
        {
            // Reuse detection: revoke every active token in this family immediately.
            var familyTokens = await db.RefreshTokens
                .Where(t => t.FamilyId == existing.FamilyId && t.RevokedAtUtc == null)
                .ToListAsync(ct);

            foreach (var token in familyTokens)
            {
                token.RevokedAtUtc = DateTime.UtcNow;
            }

            await db.SaveChangesAsync(ct);
            throw new UnauthorizedAppException("Refresh token reuse detected. Please log in again.");
        }

        if (existing.ExpiresAtUtc <= DateTime.UtcNow)
        {
            throw new UnauthorizedAppException("Refresh token has expired.");
        }

        var user = await identityGateway.FindUserByIdAsync(existing.UserId, ct)
            ?? throw new UnauthorizedAppException("User account not found.");

        existing.RevokedAtUtc = DateTime.UtcNow;
        var response = await IssueAuthResponseAsync(user, tenantContext.BusinessId, ipAddress, existing, ct);
        return response;
    }

    public async Task LogoutAsync(string? rawRefreshToken, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            return;
        }

        var tokenHash = identityGateway.HashToken(rawRefreshToken);
        var existing = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct);
        if (existing is null)
        {
            return;
        }

        var familyTokens = await db.RefreshTokens
            .Where(t => t.FamilyId == existing.FamilyId && t.RevokedAtUtc == null)
            .ToListAsync(ct);

        foreach (var token in familyTokens)
        {
            token.RevokedAtUtc = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(ct);
    }

    public async Task<AuthResponse> SwitchBusinessAsync(Guid targetBusinessId, string? ipAddress, CancellationToken ct)
    {
        var userId = tenantContext.RequireUserId();
        var user = await identityGateway.FindUserByIdAsync(userId, ct)
            ?? throw new UnauthorizedAppException("User account not found.");

        return await IssueAuthResponseAsync(user, targetBusinessId, ipAddress, null, ct);
    }

    public async Task<UserProfileDto> GetProfileAsync(CancellationToken ct)
    {
        var userId = tenantContext.RequireUserId();
        var activeBusinessId = tenantContext.RequireBusinessId();
        var user = await identityGateway.FindUserByIdAsync(userId, ct)
            ?? throw new NotFoundException("User not found.");

        var memberships = await GetUserMembershipsAsync(userId, ct);
        var active = memberships.FirstOrDefault(m => m.BusinessId == activeBusinessId)
            ?? throw new ForbiddenException("Membership not found for active business.");

        return new UserProfileDto(user.Id, user.Email, user.FullName, active.BusinessId, active.Role, memberships);
    }

    public async Task<UserProfileDto> UpdateProfileAsync(UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = tenantContext.RequireUserId();
        await identityGateway.UpdateUserProfileAsync(userId, request.FullName.Trim(), ct);
        return await GetProfileAsync(ct);
    }

    public async Task<string?> ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken ct)
        => await identityGateway.GeneratePasswordResetTokenAsync(request.Email.Trim(), ct);

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct)
        => await identityGateway.ResetPasswordAsync(request.Email.Trim(), request.Token, request.NewPassword, ct);

    private async Task<AuthResponse> IssueAuthResponseAsync(
        AuthUserResult user,
        Guid? requestedBusinessId,
        string? ipAddress,
        RefreshToken? rotatedFrom,
        CancellationToken ct)
    {
        var memberships = await GetUserMembershipsAsync(user.Id, ct);
        if (memberships.Count == 0)
        {
            throw new ForbiddenException("No active business membership exists for this user.");
        }

        var activeMembership = requestedBusinessId.HasValue
            ? memberships.FirstOrDefault(m => m.BusinessId == requestedBusinessId.Value)
              ?? throw new ForbiddenException("You do not belong to the requested business.")
            : memberships[0];

        var accessToken = identityGateway.CreateAccessToken(user, activeMembership.BusinessId, activeMembership.Role);
        var (rawRefresh, refreshHash) = identityGateway.CreateOpaqueToken();

        var newRefresh = new RefreshToken
        {
            UserId = user.Id,
            TokenHash = refreshHash,
            FamilyId = rotatedFrom?.FamilyId ?? Guid.NewGuid(),
            ExpiresAtUtc = DateTime.UtcNow.Add(RefreshTokenLifetime),
            CreatedByIp = ipAddress
        };

        if (rotatedFrom is not null)
        {
            rotatedFrom.ReplacedByTokenId = newRefresh.Id;
        }

        db.RefreshTokens.Add(newRefresh);
        await db.SaveChangesAsync(ct);

        return new AuthResponse(
            accessToken,
            DateTime.UtcNow.AddMinutes(15),
            rawRefresh,
            user.Id,
            user.Email,
            user.FullName,
            activeMembership.BusinessId,
            activeMembership.Role,
            memberships);
    }

    private async Task<List<UserBusinessSummaryDto>> GetUserMembershipsAsync(Guid userId, CancellationToken ct)
    {
        return await db.BusinessMembers
            .IgnoreQueryFilters()
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.IsActive && !m.Business.IsDeleted)
            .OrderBy(m => m.CreatedAtUtc)
            .Select(m => new UserBusinessSummaryDto(m.BusinessId, m.Business.Name, m.Business.Slug, m.Role))
            .ToListAsync(ct);
    }
}
