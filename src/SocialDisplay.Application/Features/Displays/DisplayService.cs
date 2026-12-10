using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Application.Features.Playlists;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.Displays;

public sealed class DisplayService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IAuthIdentityGateway identityGateway,
    IStorageService storageService,
    IDisplayNotifier displayNotifier)
{
    private static readonly TimeSpan HeartbeatStaleThreshold = TimeSpan.FromMinutes(2);

    public async Task<IReadOnlyList<DisplayDeviceDto>> GetDisplaysAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var devices = await db.DisplayDevices
            .AsNoTracking()
            .Include(d => d.PlaylistAssignments)
                .ThenInclude(pa => pa.Playlist)
            .Where(d => d.BusinessId == businessId)
            .OrderByDescending(d => d.CreatedAtUtc)
            .ToListAsync(ct);

        return devices.Select(MapDevice).ToList();
    }

    public async Task<DisplayDeviceDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var device = await db.DisplayDevices
            .AsNoTracking()
            .Include(d => d.PlaylistAssignments)
                .ThenInclude(pa => pa.Playlist)
            .FirstOrDefaultAsync(d => d.Id == id && d.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Display device not found.");

        return MapDevice(device);
    }

    public async Task<RegisterDisplayResponse> RegisterAsync(RegisterDisplayRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var subscription = await db.Subscriptions
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

        var currentCount = await db.DisplayDevices.CountAsync(d => d.BusinessId == businessId, ct);
        if (currentCount >= (subscription?.MaxDisplays ?? 5))
        {
            throw new ValidationAppException("Display limit reached for your current subscription plan.");
        }

        var deviceCode = await GenerateUniqueDeviceCodeAsync(ct);
        var pairingCode = DomainHelpers.GenerateCode(8);
        var pairingExpires = DateTime.UtcNow.AddMinutes(15);

        var device = new DisplayDevice
        {
            BusinessId = businessId,
            Name = request.Name.Trim(),
            Location = request.Location?.Trim(),
            DeviceCode = deviceCode,
            PairingCodeHash = identityGateway.HashToken(pairingCode),
            PairingExpiresAtUtc = pairingExpires,
            Orientation = request.Orientation,
            AudioMode = request.AudioMode,
            VolumePercent = request.VolumePercent,
            Status = DisplayStatus.PendingPairing
        };

        db.DisplayDevices.Add(device);

        if (request.DefaultPlaylistId.HasValue)
        {
            var playlistExists = await db.Playlists.AnyAsync(p => p.Id == request.DefaultPlaylistId.Value && p.BusinessId == businessId, ct);
            if (!playlistExists)
            {
                throw new NotFoundException("Default playlist not found.");
            }

            db.DisplayPlaylists.Add(new DisplayPlaylist
            {
                DisplayDeviceId = device.Id,
                PlaylistId = request.DefaultPlaylistId.Value,
                Priority = 0,
                IsDefault = true
            });
        }

        AuditHelper.AddAudit(db, businessId, userId, "DisplayRegistered", nameof(DisplayDevice), device.Id.ToString(),
            $"Registered display '{device.Name}' ({device.DeviceCode})");

        await db.SaveChangesAsync(ct);

        var dto = await GetByIdAsync(device.Id, ct);
        return new RegisterDisplayResponse(dto, pairingCode, pairingExpires, $"/display/{device.DeviceCode}");
    }

    public async Task<RegisterDisplayResponse> RegeneratePairingCodeAsync(Guid id, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var device = await db.DisplayDevices.FirstOrDefaultAsync(d => d.Id == id && d.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Display device not found.");

        var pairingCode = DomainHelpers.GenerateCode(8);
        var pairingExpires = DateTime.UtcNow.AddMinutes(15);

        device.PairingCodeHash = identityGateway.HashToken(pairingCode);
        device.PairingExpiresAtUtc = pairingExpires;
        device.DeviceTokenHash = null;
        device.Status = DisplayStatus.PendingPairing;

        AuditHelper.AddAudit(db, businessId, userId, "DisplayPairingReset", nameof(DisplayDevice), device.Id.ToString(),
            $"Regenerated pairing code for '{device.Name}'");

        await db.SaveChangesAsync(ct);

        var dto = await GetByIdAsync(device.Id, ct);
        return new RegisterDisplayResponse(dto, pairingCode, pairingExpires, $"/display/{device.DeviceCode}");
    }

    public async Task<PairDisplayResponse> PairAsync(PairDisplayRequest request, string? ipAddress, string? userAgent, CancellationToken ct)
    {
        var normalizedCode = request.DeviceCode.Trim().ToUpperInvariant();
        var normalizedPairing = request.PairingCode.Trim().ToUpperInvariant();

        var device = await db.DisplayDevices
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(d => !d.IsDeleted && d.DeviceCode == normalizedCode, ct)
            ?? throw new UnauthorizedAppException("Invalid device code or pairing code.");

        if (string.IsNullOrWhiteSpace(device.PairingCodeHash) ||
            device.PairingExpiresAtUtc is null ||
            device.PairingExpiresAtUtc <= DateTime.UtcNow)
        {
            throw new UnauthorizedAppException("Pairing code has expired. Generate a new code from the dashboard.");
        }

        var submittedHash = identityGateway.HashToken(normalizedPairing);
        if (!string.Equals(device.PairingCodeHash, submittedHash, StringComparison.Ordinal))
        {
            throw new UnauthorizedAppException("Invalid device code or pairing code.");
        }

        var deviceToken = identityGateway.CreateDeviceToken(device);
        device.DeviceTokenHash = identityGateway.HashToken(deviceToken);
        device.PairingCodeHash = null;
        device.PairingExpiresAtUtc = null;
        device.Status = DisplayStatus.Online;
        device.LastHeartbeatAtUtc = DateTime.UtcNow;

        db.PlaybackSessions.Add(new PlaybackSession
        {
            BusinessId = device.BusinessId,
            DisplayDeviceId = device.Id,
            StartedAtUtc = DateTime.UtcNow,
            ClientUserAgent = userAgent,
            IpAddress = ipAddress
        });

        AuditHelper.AddAudit(db, device.BusinessId, null, "DisplayPaired", nameof(DisplayDevice), device.Id.ToString(),
            $"Display '{device.Name}' paired from {ipAddress ?? "unknown IP"}", ipAddress);

        await db.SaveChangesAsync(ct);
        await displayNotifier.NotifyDisplayStatusChangedAsync(device.BusinessId, device.Id, DisplayStatus.Online, device.LastHeartbeatAtUtc, ct);

        return new PairDisplayResponse(device.Id, device.BusinessId, device.DeviceCode, device.Name, deviceToken);
    }

    public async Task<DisplayDeviceDto> UpdateAsync(Guid id, UpdateDisplayRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var device = await db.DisplayDevices
            .Include(d => d.PlaylistAssignments)
            .FirstOrDefaultAsync(d => d.Id == id && d.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Display device not found.");

        device.Name = request.Name.Trim();
        device.Location = request.Location?.Trim();
        device.Orientation = request.Orientation;
        device.AudioMode = request.AudioMode;
        device.VolumePercent = request.VolumePercent;

        if (request.PlaylistAssignments is not null)
        {
            var requestedIds = request.PlaylistAssignments.Select(a => a.PlaylistId).Distinct().ToList();
            var validIds = await db.Playlists
                .Where(p => p.BusinessId == businessId && requestedIds.Contains(p.Id))
                .Select(p => p.Id)
                .ToListAsync(ct);

            if (validIds.Count != requestedIds.Count)
            {
                throw new ValidationAppException("One or more assigned playlists do not belong to your business.");
            }

            db.DisplayPlaylists.RemoveRange(device.PlaylistAssignments);
            foreach (var assignment in request.PlaylistAssignments)
            {
                db.DisplayPlaylists.Add(new DisplayPlaylist
                {
                    DisplayDeviceId = device.Id,
                    PlaylistId = assignment.PlaylistId,
                    Priority = assignment.Priority,
                    IsDefault = assignment.IsDefault,
                    StartsAtUtc = assignment.StartsAtUtc,
                    EndsAtUtc = assignment.EndsAtUtc
                });
            }
        }

        AuditHelper.AddAudit(db, businessId, userId, "DisplayUpdated", nameof(DisplayDevice), device.Id.ToString(),
            $"Updated display '{device.Name}'");

        await db.SaveChangesAsync(ct);
        await displayNotifier.NotifyPlaylistUpdatedAsync(businessId, device.Id, ct);
        return await GetByIdAsync(device.Id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var device = await db.DisplayDevices.FirstOrDefaultAsync(d => d.Id == id && d.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Display device not found.");

        device.IsDeleted = true;
        device.DeletedAtUtc = DateTime.UtcNow;
        device.Status = DisplayStatus.Suspended;
        device.DeviceTokenHash = null;

        AuditHelper.AddAudit(db, businessId, userId, "DisplayDeleted", nameof(DisplayDevice), device.Id.ToString(),
            $"Deleted display '{device.Name}'");

        await db.SaveChangesAsync(ct);
        await displayNotifier.SendRemoteCommandAsync(device.Id, "reload", null, ct);
    }

    public async Task SendCommandAsync(Guid id, DisplayCommandRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin, TenantRole.Editor);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var device = await db.DisplayDevices.FirstOrDefaultAsync(d => d.Id == id && d.BusinessId == businessId, ct)
            ?? throw new NotFoundException("Display device not found.");

        var cmd = request.Command.ToLowerInvariant();
        if (cmd == "set_volume" && request.VolumePercent.HasValue)
        {
            device.VolumePercent = request.VolumePercent.Value;
            await db.SaveChangesAsync(ct);
        }
        else if (cmd is "mute" or "unmute")
        {
            device.AudioMode = cmd == "mute" ? AudioMode.Muted : AudioMode.UnmutedAfterActivation;
            await db.SaveChangesAsync(ct);
        }

        AuditHelper.AddAudit(db, businessId, userId, "DisplayCommandSent", nameof(DisplayDevice), device.Id.ToString(),
            $"Sent '{cmd}' command to '{device.Name}'");
        await db.SaveChangesAsync(ct);

        await displayNotifier.SendRemoteCommandAsync(device.Id, cmd, new { request.VolumePercent }, ct);
    }

    public async Task<PlaybackManifestDto> GetManifestAsync(string deviceCode, CancellationToken ct)
    {
        var normalized = deviceCode.Trim().ToUpperInvariant();
        var device = await db.DisplayDevices
            .IgnoreQueryFilters()
            .Include(d => d.Business)
            .Include(d => d.PlaylistAssignments)
                .ThenInclude(pa => pa.Playlist)
                    .ThenInclude(p => p.Items.OrderBy(i => i.SortOrder))
                        .ThenInclude(pi => pi.MediaItem)
                            .ThenInclude(mi => mi.MediaSource)
            .FirstOrDefaultAsync(d => !d.IsDeleted && d.DeviceCode == normalized, ct)
            ?? throw new NotFoundException("Display not found.");

        if (tenantContext.DisplayDeviceId != device.Id && tenantContext.BusinessId != device.BusinessId)
        {
            throw new ForbiddenException("Device token does not match this display.");
        }

        if (device.Status == DisplayStatus.PendingPairing || device.Status == DisplayStatus.Suspended)
        {
            throw new UnauthorizedAppException("Display is not paired or has been suspended.");
        }

        var now = DateTime.UtcNow;
        var activeAssignment = PlaylistScheduleEvaluator.SelectActiveAssignment(
            device.PlaylistAssignments, device.Business.TimeZoneId, now);

        var items = new List<PlaybackItemManifestDto>();
        if (activeAssignment?.Playlist is { } playlist)
        {
            foreach (var item in playlist.Items.OrderBy(i => i.SortOrder))
            {
                if (!item.IsEnabled || item.MediaItem.IsDeleted || !item.MediaItem.IsActive)
                {
                    continue;
                }

                if (item.MediaItem.MediaSource.SyncStatus == MediaSyncStatus.Unavailable)
                {
                    continue;
                }

                var mediaUrl = await ResolvePlayableUrlAsync(item.MediaItem, ct);
                if (string.IsNullOrWhiteSpace(mediaUrl))
                {
                    continue;
                }

                items.Add(new PlaybackItemManifestDto(
                    item.Id,
                    item.MediaItemId,
                    item.MediaItem.Title,
                    item.MediaItem.MediaType,
                    item.MediaItem.MediaSource.SourceType,
                    mediaUrl,
                    item.MediaItem.MediaSource.Permalink,
                    item.MediaItem.ThumbnailUrl,
                    item.DurationOverrideSeconds ?? item.MediaItem.DurationSeconds,
                    item.MediaItem.HasAudio));
            }
        }

        string? logoUrl = null;
        if (!string.IsNullOrWhiteSpace(device.Business.LogoStorageKey))
        {
            logoUrl = await storageService.GetAccessibleUrlAsync(device.BusinessId, device.Business.LogoStorageKey, TimeSpan.FromHours(8), ct);
        }

        var versionInput = string.Join("|",
            activeAssignment?.PlaylistId,
            device.Orientation,
            device.AudioMode,
            device.VolumePercent,
            activeAssignment?.Playlist.TransitionEffect,
            activeAssignment?.Playlist.LoopEnabled,
            string.Join(",", items.Select(i => $"{i.PlaylistItemId}:{i.DurationSeconds}:{i.MediaUrl}")));

        return new PlaybackManifestDto(
            device.Id,
            device.DeviceCode,
            device.Name,
            device.Business.Name,
            logoUrl,
            device.Business.PrimaryColor,
            device.Orientation,
            device.AudioMode,
            device.VolumePercent,
            activeAssignment?.PlaylistId,
            activeAssignment?.Playlist.Name,
            activeAssignment?.Playlist.TransitionEffect ?? device.Business.DefaultTransition,
            activeAssignment?.Playlist.LoopEnabled ?? true,
            DomainHelpers.Sha256Hex(versionInput),
            now,
            items);
    }

    public async Task RecordTelemetryAsync(string deviceCode, DisplayTelemetryRequest request, string? ipAddress, string? userAgent, CancellationToken ct)
    {
        var normalized = deviceCode.Trim().ToUpperInvariant();
        var device = await db.DisplayDevices
            .IgnoreQueryFilters()
            .FirstOrDefaultAsync(d => !d.IsDeleted && d.DeviceCode == normalized, ct)
            ?? throw new NotFoundException("Display not found.");

        if (tenantContext.DisplayDeviceId != device.Id)
        {
            throw new ForbiddenException("Device token does not match this display.");
        }

        var wasOnline = device.Status == DisplayStatus.Online;
        device.LastHeartbeatAtUtc = DateTime.UtcNow;
        device.Status = DisplayStatus.Online;

        var session = await db.PlaybackSessions
            .Where(s => s.DisplayDeviceId == device.Id && s.EndedAtUtc == null)
            .OrderByDescending(s => s.StartedAtUtc)
            .FirstOrDefaultAsync(ct);

        if (session is null || session.StartedAtUtc < DateTime.UtcNow.AddHours(-12))
        {
            if (session is not null)
            {
                session.EndedAtUtc = DateTime.UtcNow;
            }

            session = new PlaybackSession
            {
                BusinessId = device.BusinessId,
                DisplayDeviceId = device.Id,
                PlaylistId = request.PlaylistId,
                StartedAtUtc = DateTime.UtcNow,
                ClientUserAgent = userAgent,
                IpAddress = ipAddress
            };
            db.PlaybackSessions.Add(session);
        }

        session.PlaylistId = request.PlaylistId ?? session.PlaylistId;
        session.ItemsPlayedCount += Math.Max(0, request.ItemsPlayedDelta);
        session.ErrorCount += Math.Max(0, request.ErrorDelta);

        await db.SaveChangesAsync(ct);

        if (!wasOnline)
        {
            await displayNotifier.NotifyDisplayStatusChangedAsync(device.BusinessId, device.Id, DisplayStatus.Online, device.LastHeartbeatAtUtc, ct);
        }
    }

    private async Task<string?> ResolvePlayableUrlAsync(MediaItem item, CancellationToken ct)
    {
        if (item.MediaSource.SourceType == MediaSourceType.UploadedFile &&
            !string.IsNullOrWhiteSpace(item.MediaSource.StorageKey))
        {
            return await storageService.GetAccessibleUrlAsync(item.Id, item.MediaSource.StorageKey, TimeSpan.FromHours(12), ct);
        }

        return item.MediaSource.CdnUrl ?? item.MediaSource.OriginalUrl;
    }

    private async Task<string> GenerateUniqueDeviceCodeAsync(CancellationToken ct)
    {
        for (var i = 0; i < 10; i++)
        {
            var code = $"TV-{DomainHelpers.GenerateCode(6)}";
            var exists = await db.DisplayDevices.IgnoreQueryFilters().AnyAsync(d => d.DeviceCode == code, ct);
            if (!exists)
            {
                return code;
            }
        }

        return $"TV-{Guid.NewGuid():N}"[..11].ToUpperInvariant();
    }

    private static DisplayDeviceDto MapDevice(DisplayDevice d)
    {
        var effectiveStatus = d.Status;
        if (effectiveStatus == DisplayStatus.Online &&
            (d.LastHeartbeatAtUtc is null || DateTime.UtcNow - d.LastHeartbeatAtUtc.Value > HeartbeatStaleThreshold))
        {
            effectiveStatus = DisplayStatus.Offline;
        }

        var assignments = d.PlaylistAssignments
            .Where(pa => pa.Playlist is not null && !pa.Playlist.IsDeleted)
            .OrderByDescending(pa => pa.Priority)
            .Select(pa => new DisplayPlaylistAssignmentDto(
                pa.PlaylistId,
                pa.Playlist.Name,
                pa.Priority,
                pa.IsDefault,
                pa.StartsAtUtc,
                pa.EndsAtUtc))
            .ToList();

        return new DisplayDeviceDto(
            d.Id,
            d.Name,
            d.Location,
            d.DeviceCode,
            d.Orientation,
            d.AudioMode,
            d.VolumePercent,
            effectiveStatus,
            d.LastHeartbeatAtUtc,
            d.CreatedAtUtc,
            assignments);
    }
}
