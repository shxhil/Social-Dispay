using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Application.Common.Models;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.Media;

public sealed class MediaService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IStorageService storageService,
    IEnumerable<ISocialMediaProvider> socialProviders)
{
    private const long MaxImageBytes = 10 * 1024 * 1024;
    private const long MaxVideoBytes = 100 * 1024 * 1024;

    private static readonly Dictionary<string, (MediaType Type, string[] AllowedMimes)> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = (MediaType.Image, ["image/jpeg", "image/pjpeg"]),
        [".jpeg"] = (MediaType.Image, ["image/jpeg", "image/pjpeg"]),
        [".png"] = (MediaType.Image, ["image/png"]),
        [".webp"] = (MediaType.Image, ["image/webp"]),
        [".mp4"] = (MediaType.Video, ["video/mp4"]),
        [".webm"] = (MediaType.Video, ["video/webm"])
    };

    public async Task<PagedResult<MediaItemDto>> GetMediaAsync(MediaQueryParameters query, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 100);

        var baseQuery = db.MediaItems
            .AsNoTracking()
            .Include(m => m.MediaSource)
            .Where(m => m.BusinessId == businessId);

        if (query.MediaType.HasValue)
        {
            baseQuery = baseQuery.Where(m => m.MediaType == query.MediaType.Value);
        }

        if (query.SourceType.HasValue)
        {
            baseQuery = baseQuery.Where(m => m.MediaSource.SourceType == query.SourceType.Value);
        }

        if (query.IsActive.HasValue)
        {
            baseQuery = baseQuery.Where(m => m.IsActive == query.IsActive.Value);
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim().ToLower();
            baseQuery = baseQuery.Where(m =>
                m.Title.ToLower().Contains(term) ||
                (m.Caption != null && m.Caption.ToLower().Contains(term)));
        }

        var total = await baseQuery.CountAsync(ct);
        var items = await baseQuery
            .OrderByDescending(m => m.CreatedAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var dtos = new List<MediaItemDto>(items.Count);
        foreach (var item in items)
        {
            dtos.Add(await MapToDtoAsync(item, ct));
        }

        return new PagedResult<MediaItemDto>(dtos, total, page, pageSize);
    }

    public async Task<MediaItemDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var item = await db.MediaItems
            .AsNoTracking()
            .Include(m => m.MediaSource)
            .FirstOrDefaultAsync(m => m.Id == id && m.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Media item not found.");

        return await MapToDtoAsync(item, ct);
    }

    public async Task<MediaItemDto> UploadAsync(
        Stream fileStream,
        string originalFileName,
        string contentType,
        long fileSizeBytes,
        string? title,
        int? durationSeconds,
        CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var ext = Path.GetExtension(originalFileName).ToLowerInvariant();
        if (!AllowedExtensions.TryGetValue(ext, out var spec))
        {
            throw new ValidationAppException("Unsupported file type. Allowed: .jpg, .jpeg, .png, .webp, .mp4, .webm.");
        }

        if (!spec.AllowedMimes.Contains(contentType, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationAppException($"MIME type '{contentType}' does not match extension '{ext}'.");
        }

        var maxBytes = spec.Type == MediaType.Image ? MaxImageBytes : MaxVideoBytes;
        if (fileSizeBytes <= 0 || fileSizeBytes > maxBytes)
        {
            throw new ValidationAppException($"File size must be between 1 byte and {maxBytes / (1024 * 1024)} MB.");
        }

        await ValidateMagicBytesAsync(fileStream, ext, ct);
        await EnsureStorageQuotaAvailableAsync(businessId, fileSizeBytes, ct);

        var business = await db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var storageKey = $"tenants/{businessId}/media/{Guid.NewGuid():N}{ext}";
        var stored = await storageService.UploadAsync(fileStream, storageKey, contentType, ct);

        var effectiveTitle = string.IsNullOrWhiteSpace(title)
            ? Path.GetFileNameWithoutExtension(originalFileName)
            : title.Trim();

        var effectiveDuration = durationSeconds ?? (spec.Type == MediaType.Video ? 30 : business.DefaultDurationSeconds);

        var source = new MediaSource
        {
            BusinessId = businessId,
            SourceType = MediaSourceType.UploadedFile,
            StorageKey = stored.StorageKey,
            OriginalFileName = Path.GetFileName(originalFileName),
            MimeType = contentType,
            FileSizeBytes = stored.SizeBytes,
            SyncStatus = MediaSyncStatus.Ready,
            LastSyncedAtUtc = DateTime.UtcNow
        };

        var mediaItem = new MediaItem
        {
            BusinessId = businessId,
            MediaSource = source,
            CreatedByUserId = userId,
            Title = effectiveTitle,
            MediaType = spec.Type,
            DurationSeconds = Math.Clamp(effectiveDuration, 3, 600),
            HasAudio = spec.Type == MediaType.Video,
            IsActive = true
        };

        db.MediaSources.Add(source);
        db.MediaItems.Add(mediaItem);
        AuditHelper.AddAudit(db, businessId, userId, "MediaUploaded", nameof(MediaItem), mediaItem.Id.ToString(),
            $"Uploaded {spec.Type} '{mediaItem.Title}'");

        await db.SaveChangesAsync(ct);
        return await MapToDtoAsync(mediaItem, ct);
    }

    public async Task<MediaItemDto> ImportFromUrlAsync(ImportMediaFromUrlRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var provider = socialProviders.FirstOrDefault(p => p.Platform == SocialPlatform.Instagram)
            ?? throw new ExternalIntegrationException("Instagram provider is not registered.", 500);

        var inspect = await provider.InspectMediaUrlAsync(request.Url.Trim(), ct);
        if (!inspect.IsValid)
        {
            throw new ValidationAppException(inspect.WarningMessage ?? "Invalid Instagram post or Reel URL.");
        }

        var business = await db.Businesses.AsNoTracking().FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var source = new MediaSource
        {
            BusinessId = businessId,
            SourceType = inspect.SourceType,
            ExternalMediaId = inspect.ExternalMediaId,
            OriginalUrl = inspect.NormalizedUrl,
            Permalink = inspect.NormalizedUrl,
            SyncStatus = MediaSyncStatus.Ready,
            SyncError = inspect.WarningMessage,
            LastSyncedAtUtc = DateTime.UtcNow
        };

        var mediaItem = new MediaItem
        {
            BusinessId = businessId,
            MediaSource = source,
            CreatedByUserId = userId,
            Title = string.IsNullOrWhiteSpace(request.Title)
                ? (inspect.TitleSuggestion ?? "Instagram Media")
                : request.Title.Trim(),
            MediaType = inspect.MediaType,
            DurationSeconds = request.DurationSeconds ?? Math.Max(business.DefaultDurationSeconds, 15),
            HasAudio = true,
            IsActive = true
        };

        db.MediaSources.Add(source);
        db.MediaItems.Add(mediaItem);
        AuditHelper.AddAudit(db, businessId, userId, "MediaImportedFromUrl", nameof(MediaItem), mediaItem.Id.ToString(),
            $"Added Instagram URL '{inspect.NormalizedUrl}'");

        await db.SaveChangesAsync(ct);
        return await MapToDtoAsync(mediaItem, ct);
    }

    public async Task<MediaItemDto> UpdateAsync(Guid id, UpdateMediaItemRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var item = await db.MediaItems
            .Include(m => m.MediaSource)
            .FirstOrDefaultAsync(m => m.Id == id && m.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Media item not found.");

        item.Title = request.Title.Trim();
        item.Caption = request.Caption?.Trim();
        item.DurationSeconds = request.DurationSeconds;
        item.IsActive = request.IsActive;

        AuditHelper.AddAudit(db, businessId, userId, "MediaUpdated", nameof(MediaItem), item.Id.ToString(),
            $"Updated media '{item.Title}'");

        await db.SaveChangesAsync(ct);
        return await MapToDtoAsync(item, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var item = await db.MediaItems
            .Include(m => m.MediaSource)
            .FirstOrDefaultAsync(m => m.Id == id && m.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Media item not found.");

        item.IsDeleted = true;
        item.DeletedAtUtc = DateTime.UtcNow;
        item.IsActive = false;

        var playlistItems = await db.PlaylistItems.Where(pi => pi.MediaItemId == id).ToListAsync(ct);
        if (playlistItems.Count > 0)
        {
            db.PlaylistItems.RemoveRange(playlistItems);
        }

        AuditHelper.AddAudit(db, businessId, userId, "MediaDeleted", nameof(MediaItem), item.Id.ToString(),
            $"Deleted media '{item.Title}'");

        await db.SaveChangesAsync(ct);

        if (item.MediaSource.SourceType == MediaSourceType.UploadedFile &&
            !string.IsNullOrWhiteSpace(item.MediaSource.StorageKey))
        {
            await storageService.DeleteAsync(item.MediaSource.StorageKey, ct);
        }
    }

    public async Task<MediaItemDto> MapToDtoAsync(MediaItem item, CancellationToken ct)
    {
        string? accessibleUrl = null;
        if (item.MediaSource.SourceType == MediaSourceType.UploadedFile &&
            !string.IsNullOrWhiteSpace(item.MediaSource.StorageKey))
        {
            accessibleUrl = await storageService.GetAccessibleUrlAsync(item.Id, item.MediaSource.StorageKey, TimeSpan.FromHours(4), ct);
        }
        else if (!string.IsNullOrWhiteSpace(item.MediaSource.CdnUrl))
        {
            accessibleUrl = item.MediaSource.CdnUrl;
        }
        else
        {
            accessibleUrl = item.MediaSource.OriginalUrl;
        }

        return new MediaItemDto(
            item.Id,
            item.Title,
            item.Caption,
            item.MediaType,
            item.MediaSource.SourceType,
            item.MediaSource.SyncStatus,
            item.MediaSource.SyncError,
            accessibleUrl,
            item.ThumbnailUrl,
            item.MediaSource.Permalink,
            item.MediaSource.OriginalUrl,
            item.DurationSeconds,
            item.Width,
            item.Height,
            item.HasAudio,
            item.IsActive,
            item.MediaSource.FileSizeBytes,
            item.MediaSource.MimeType,
            item.CreatedAtUtc);
    }

    private async Task EnsureStorageQuotaAvailableAsync(Guid businessId, long incomingBytes, CancellationToken ct)
    {
        var subscription = await db.Subscriptions
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

        var maxBytes = (long)(subscription?.MaxStorageMb ?? 1024) * 1024L * 1024L;
        var usedBytes = await db.MediaSources
            .AsNoTracking()
            .Where(ms => ms.BusinessId == businessId && ms.FileSizeBytes != null)
            .SumAsync(ms => ms.FileSizeBytes ?? 0L, ct);

        if (usedBytes + incomingBytes > maxBytes)
        {
            throw new ValidationAppException("Storage quota exceeded for the current plan. Delete unused media or upgrade your plan.");
        }
    }

    private static async Task ValidateMagicBytesAsync(Stream stream, string ext, CancellationToken ct)
    {
        var header = new byte[12];
        var read = await stream.ReadAsync(header.AsMemory(0, header.Length), ct);
        stream.Position = 0;

        if (read < 4)
        {
            throw new ValidationAppException("File appears empty or corrupted.");
        }

        var valid = ext switch
        {
            ".jpg" or ".jpeg" => header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF,
            ".png" => header[0] == 0x89 && header[1] == 0x50 && header[2] == 0x4E && header[3] == 0x47,
            ".webp" => read >= 12 &&
                       header[0] == 'R' && header[1] == 'I' && header[2] == 'F' && header[3] == 'F' &&
                       header[8] == 'W' && header[9] == 'E' && header[10] == 'B' && header[11] == 'P',
            ".mp4" => read >= 8 && header[4] == 'f' && header[5] == 't' && header[6] == 'y' && header[7] == 'p',
            ".webm" => header[0] == 0x1A && header[1] == 0x45 && header[2] == 0xDF && header[3] == 0xA3,
            _ => false
        };

        if (!valid)
        {
            throw new ValidationAppException($"Uploaded file content does not match a valid {ext} file signature.");
        }
    }
}
