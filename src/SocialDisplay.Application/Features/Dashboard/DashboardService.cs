using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.Dashboard;

public sealed record RecentActivityDto(
    Guid Id,
    string Action,
    string EntityType,
    string Summary,
    DateTime CreatedAtUtc);

public sealed record DashboardOverviewDto(
    int TotalDisplays,
    int OnlineDisplays,
    int OfflineDisplays,
    int PendingDisplays,
    int TotalMediaItems,
    int ActivePlaylists,
    int ConnectedSocialAccounts,
    long StorageUsedBytes,
    int StorageQuotaMb,
    int MaxDisplays,
    long TotalItemsPlayedLast7Days,
    IReadOnlyList<RecentActivityDto> RecentActivities);

public sealed class DashboardService(IAppDbContext db, ITenantContext tenantContext)
{
    public async Task<DashboardOverviewDto> GetOverviewAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var staleThreshold = DateTime.UtcNow.AddMinutes(-2);

        var displays = await db.DisplayDevices
            .AsNoTracking()
            .Where(d => d.BusinessId == businessId)
            .Select(d => new { d.Status, d.LastHeartbeatAtUtc })
            .ToListAsync(ct);

        var online = displays.Count(d => d.Status == DisplayStatus.Online && d.LastHeartbeatAtUtc >= staleThreshold);
        var pending = displays.Count(d => d.Status == DisplayStatus.PendingPairing);
        var offline = displays.Count - online - pending;

        var totalMedia = await db.MediaItems.AsNoTracking().CountAsync(m => m.BusinessId == businessId, ct);
        var activePlaylists = await db.Playlists.AsNoTracking().CountAsync(p => p.BusinessId == businessId && p.IsActive, ct);
        var connectedSocial = await db.SocialAccounts.AsNoTracking().CountAsync(s => s.BusinessId == businessId && s.Status == SocialAccountStatus.Connected, ct);

        var storageUsedBytes = await db.MediaSources
            .AsNoTracking()
            .Where(ms => ms.BusinessId == businessId && ms.FileSizeBytes != null)
            .SumAsync(ms => ms.FileSizeBytes ?? 0L, ct);

        var subscription = await db.Subscriptions
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

        var sevenDaysAgo = DateTime.UtcNow.AddDays(-7);
        var itemsPlayed = await db.PlaybackSessions
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId && s.StartedAtUtc >= sevenDaysAgo)
            .SumAsync(s => (long)s.ItemsPlayedCount, ct);

        var activities = await db.AuditLogs
            .AsNoTracking()
            .Where(a => a.BusinessId == businessId)
            .OrderByDescending(a => a.CreatedAtUtc)
            .Take(10)
            .Select(a => new RecentActivityDto(a.Id, a.Action, a.EntityType, a.Summary, a.CreatedAtUtc))
            .ToListAsync(ct);

        return new DashboardOverviewDto(
            displays.Count,
            online,
            offline,
            pending,
            totalMedia,
            activePlaylists,
            connectedSocial,
            storageUsedBytes,
            subscription?.MaxStorageMb ?? 1024,
            subscription?.MaxDisplays ?? 5,
            itemsPlayed,
            activities);
    }
}
