using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.Playlists;

public sealed class PlaylistService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IStorageService storageService,
    IDisplayNotifier displayNotifier)
{
    public async Task<IReadOnlyList<PlaylistSummaryDto>> GetPlaylistsAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var playlists = await db.Playlists
            .AsNoTracking()
            .Include(p => p.Items)
                .ThenInclude(pi => pi.MediaItem)
            .Where(p => p.BusinessId == businessId)
            .OrderByDescending(p => p.UpdatedAtUtc)
            .ToListAsync(ct);

        return playlists.Select(p =>
        {
            var activeItems = p.Items.Where(i => i.IsEnabled && !i.MediaItem.IsDeleted && i.MediaItem.IsActive).ToList();
            var totalDuration = activeItems.Sum(i => i.DurationOverrideSeconds ?? i.MediaItem.DurationSeconds);

            return new PlaylistSummaryDto(
                p.Id,
                p.Name,
                p.Description,
                p.TransitionEffect,
                p.DefaultItemDurationSeconds,
                p.LoopEnabled,
                p.IsActive,
                p.Items.Count,
                totalDuration,
                p.ScheduleStartUtc,
                p.ScheduleEndUtc,
                p.DaysOfWeekMask,
                p.DailyStartTime,
                p.DailyEndTime,
                p.UpdatedAtUtc);
        }).ToList();
    }

    public async Task<PlaylistDetailDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var playlist = await db.Playlists
            .AsNoTracking()
            .Include(p => p.Items.OrderBy(i => i.SortOrder))
                .ThenInclude(pi => pi.MediaItem)
                    .ThenInclude(mi => mi.MediaSource)
            .FirstOrDefaultAsync(p => p.Id == id && p.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Playlist not found.");

        var itemDtos = new List<PlaylistItemDto>();
        foreach (var item in playlist.Items.OrderBy(i => i.SortOrder))
        {
            if (item.MediaItem.IsDeleted)
            {
                continue;
            }

            var mediaUrl = await ResolveMediaUrlAsync(item.MediaItem, ct);
            var effectiveDuration = item.DurationOverrideSeconds ?? item.MediaItem.DurationSeconds;

            itemDtos.Add(new PlaylistItemDto(
                item.Id,
                item.MediaItemId,
                item.MediaItem.Title,
                item.MediaItem.MediaType,
                item.MediaItem.MediaSource.SourceType,
                mediaUrl,
                item.MediaItem.ThumbnailUrl,
                item.SortOrder,
                item.MediaItem.DurationSeconds,
                item.DurationOverrideSeconds,
                effectiveDuration,
                item.IsEnabled,
                item.MediaItem.HasAudio));
        }

        return new PlaylistDetailDto(
            playlist.Id,
            playlist.Name,
            playlist.Description,
            playlist.TransitionEffect,
            playlist.DefaultItemDurationSeconds,
            playlist.LoopEnabled,
            playlist.IsActive,
            playlist.ScheduleStartUtc,
            playlist.ScheduleEndUtc,
            playlist.DaysOfWeekMask,
            playlist.DailyStartTime,
            playlist.DailyEndTime,
            itemDtos,
            playlist.UpdatedAtUtc);
    }

    public async Task<PlaylistDetailDto> CreateAsync(CreatePlaylistRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var playlist = new Playlist
        {
            BusinessId = businessId,
            Name = request.Name.Trim(),
            Description = request.Description?.Trim(),
            TransitionEffect = request.TransitionEffect,
            DefaultItemDurationSeconds = request.DefaultItemDurationSeconds,
            LoopEnabled = request.LoopEnabled,
            IsActive = true
        };

        db.Playlists.Add(playlist);
        AuditHelper.AddAudit(db, businessId, userId, "PlaylistCreated", nameof(Playlist), playlist.Id.ToString(),
            $"Created playlist '{playlist.Name}'");

        await db.SaveChangesAsync(ct);
        return await GetByIdAsync(playlist.Id, ct);
    }

    public async Task<PlaylistDetailDto> UpdateAsync(Guid id, UpdatePlaylistRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var playlist = await db.Playlists.FirstOrDefaultAsync(p => p.Id == id && p.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Playlist not found.");

        playlist.Name = request.Name.Trim();
        playlist.Description = request.Description?.Trim();
        playlist.TransitionEffect = request.TransitionEffect;
        playlist.DefaultItemDurationSeconds = request.DefaultItemDurationSeconds;
        playlist.LoopEnabled = request.LoopEnabled;
        playlist.IsActive = request.IsActive;
        playlist.ScheduleStartUtc = request.ScheduleStartUtc;
        playlist.ScheduleEndUtc = request.ScheduleEndUtc;
        playlist.DaysOfWeekMask = request.DaysOfWeekMask;
        playlist.DailyStartTime = string.IsNullOrWhiteSpace(request.DailyStartTime) ? null : request.DailyStartTime.Trim();
        playlist.DailyEndTime = string.IsNullOrWhiteSpace(request.DailyEndTime) ? null : request.DailyEndTime.Trim();

        AuditHelper.AddAudit(db, businessId, userId, "PlaylistUpdated", nameof(Playlist), playlist.Id.ToString(),
            $"Updated playlist '{playlist.Name}'");

        await db.SaveChangesAsync(ct);
        await NotifyAffectedDisplaysAsync(businessId, id, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var playlist = await db.Playlists.FirstOrDefaultAsync(p => p.Id == id && p.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Playlist not found.");

        playlist.IsDeleted = true;
        playlist.DeletedAtUtc = DateTime.UtcNow;
        playlist.IsActive = false;

        var affectedDisplayIds = await db.DisplayPlaylists
            .Where(dp => dp.PlaylistId == id)
            .Select(dp => dp.DisplayDeviceId)
            .Distinct()
            .ToListAsync(ct);

        AuditHelper.AddAudit(db, businessId, userId, "PlaylistDeleted", nameof(Playlist), playlist.Id.ToString(),
            $"Deleted playlist '{playlist.Name}'");

        await db.SaveChangesAsync(ct);
        if (affectedDisplayIds.Count > 0)
        {
            await displayNotifier.NotifyDisplaysPlaylistUpdatedAsync(businessId, affectedDisplayIds, ct);
        }
    }

    public async Task<PlaylistDetailDto> AddItemAsync(Guid playlistId, AddPlaylistItemRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var playlistExists = await db.Playlists.AnyAsync(p => p.Id == playlistId && p.BusinessId == businessId, ct);
        if (!playlistExists)
        {
            throw new NotFoundException("Playlist not found.");
        }

        var mediaItem = await db.MediaItems.FirstOrDefaultAsync(m => m.Id == request.MediaItemId && m.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Media item not found.");

        var maxOrder = await db.PlaylistItems
            .Where(pi => pi.PlaylistId == playlistId)
            .Select(pi => (int?)pi.SortOrder)
            .MaxAsync(ct) ?? -1;

        var entry = new PlaylistItem
        {
            PlaylistId = playlistId,
            MediaItemId = mediaItem.Id,
            SortOrder = maxOrder + 1,
            DurationOverrideSeconds = request.DurationOverrideSeconds,
            IsEnabled = request.IsEnabled
        };

        db.PlaylistItems.Add(entry);
        AuditHelper.AddAudit(db, businessId, userId, "PlaylistItemAdded", nameof(Playlist), playlistId.ToString(),
            $"Added '{mediaItem.Title}' to playlist");

        await db.SaveChangesAsync(ct);
        await NotifyAffectedDisplaysAsync(businessId, playlistId, ct);
        return await GetByIdAsync(playlistId, ct);
    }

    public async Task<PlaylistDetailDto> ReorderItemsAsync(Guid playlistId, ReorderPlaylistItemsRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();

        var playlist = await db.Playlists
            .Include(p => p.Items)
            .FirstOrDefaultAsync(p => p.Id == playlistId && p.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Playlist not found.");

        var itemMap = playlist.Items.ToDictionary(i => i.Id);
        foreach (var entry in request.Items)
        {
            if (!itemMap.TryGetValue(entry.PlaylistItemId, out var target))
            {
                throw new ValidationAppException($"Playlist item '{entry.PlaylistItemId}' does not belong to this playlist.");
            }

            target.SortOrder = entry.SortOrder;
            target.DurationOverrideSeconds = entry.DurationOverrideSeconds;
            target.IsEnabled = entry.IsEnabled;
        }

        await db.SaveChangesAsync(ct);
        await NotifyAffectedDisplaysAsync(businessId, playlistId, ct);
        return await GetByIdAsync(playlistId, ct);
    }

    public async Task<PlaylistDetailDto> RemoveItemAsync(Guid playlistId, Guid playlistItemId, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();

        var playlist = await db.Playlists
            .Include(p => p.Items)
            .FirstOrDefaultAsync(p => p.Id == playlistId && p.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Playlist not found.");

        var item = playlist.Items.FirstOrDefault(i => i.Id == playlistItemId)
            ?? throw new NotFoundException("Playlist item not found.");

        db.PlaylistItems.Remove(item);

        var remaining = playlist.Items.Where(i => i.Id != playlistItemId).OrderBy(i => i.SortOrder).ToList();
        for (var i = 0; i < remaining.Count; i++)
        {
            remaining[i].SortOrder = i;
        }

        await db.SaveChangesAsync(ct);
        await NotifyAffectedDisplaysAsync(businessId, playlistId, ct);
        return await GetByIdAsync(playlistId, ct);
    }

    private async Task NotifyAffectedDisplaysAsync(Guid businessId, Guid playlistId, CancellationToken ct)
    {
        var displayIds = await db.DisplayPlaylists
            .Where(dp => dp.PlaylistId == playlistId)
            .Select(dp => dp.DisplayDeviceId)
            .Distinct()
            .ToListAsync(ct);

        if (displayIds.Count > 0)
        {
            await displayNotifier.NotifyDisplaysPlaylistUpdatedAsync(businessId, displayIds, ct);
        }
    }

    private async Task<string?> ResolveMediaUrlAsync(MediaItem item, CancellationToken ct)
    {
        if (item.MediaSource.SourceType == MediaSourceType.UploadedFile &&
            !string.IsNullOrWhiteSpace(item.MediaSource.StorageKey))
        {
            return await storageService.GetAccessibleUrlAsync(item.Id, item.MediaSource.StorageKey, TimeSpan.FromHours(4), ct);
        }

        return item.MediaSource.CdnUrl ?? item.MediaSource.OriginalUrl;
    }
}
