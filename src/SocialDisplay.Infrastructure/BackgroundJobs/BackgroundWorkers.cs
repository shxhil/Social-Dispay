using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Infrastructure.BackgroundJobs;

public sealed class DisplayOfflineMonitorWorker(
    IServiceScopeFactory scopeFactory,
    ILogger<DisplayOfflineMonitorWorker> logger) : BackgroundService
{
    private static readonly TimeSpan CheckInterval = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan StaleThreshold = TimeSpan.FromMinutes(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(CheckInterval, stoppingToken);

                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
                var notifier = scope.ServiceProvider.GetRequiredService<IDisplayNotifier>();

                var cutoff = DateTime.UtcNow - StaleThreshold;
                var staleDevices = await db.DisplayDevices
                    .IgnoreQueryFilters()
                    .Where(d => !d.IsDeleted && d.Status == DisplayStatus.Online &&
                                (d.LastHeartbeatAtUtc == null || d.LastHeartbeatAtUtc < cutoff))
                    .ToListAsync(stoppingToken);

                if (staleDevices.Count > 0)
                {
                    foreach (var device in staleDevices)
                    {
                        device.Status = DisplayStatus.Offline;
                    }

                    await db.SaveChangesAsync(stoppingToken);

                    foreach (var device in staleDevices)
                    {
                        await notifier.NotifyDisplayStatusChangedAsync(
                            device.BusinessId, device.Id, DisplayStatus.Offline, device.LastHeartbeatAtUtc, stoppingToken);
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Error inside DisplayOfflineMonitorWorker.");
            }
        }
    }
}

public sealed class SocialMediaSyncWorker(
    IServiceScopeFactory scopeFactory,
    ILogger<SocialMediaSyncWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(4);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(Interval, stoppingToken);

                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<IAppDbContext>();
                var protector = scope.ServiceProvider.GetRequiredService<ITokenProtector>();
                var providers = scope.ServiceProvider.GetServices<ISocialMediaProvider>().ToList();

                var accounts = await db.SocialAccounts
                    .IgnoreQueryFilters()
                    .Where(a => !a.IsDeleted && a.Status == SocialAccountStatus.Connected)
                    .ToListAsync(stoppingToken);

                foreach (var account in accounts)
                {
                    var provider = providers.FirstOrDefault(p => p.Platform == account.Platform);
                    if (provider is null || !provider.IsConfigured || string.IsNullOrWhiteSpace(account.EncryptedAccessToken))
                    {
                        continue;
                    }

                    try
                    {
                        var rawToken = protector.Unprotect(account.EncryptedAccessToken);

                        // Proactively refresh Instagram 60-day tokens when within 10 days of expiry
                        if (account.TokenExpiresAtUtc.HasValue &&
                            account.TokenExpiresAtUtc.Value <= DateTime.UtcNow.AddDays(10))
                        {
                            var refreshed = await provider.RefreshTokenAsync(rawToken, stoppingToken);
                            rawToken = refreshed.AccessToken;
                            account.EncryptedAccessToken = protector.Protect(rawToken);
                            account.TokenExpiresAtUtc = refreshed.ExpiresAtUtc;
                        }

                        var assets = await provider.FetchAccountMediaAsync(rawToken, account.ExternalAccountId, stoppingToken);
                        var assetMap = assets.ToDictionary(a => a.ExternalMediaId);

                        var sources = await db.MediaSources
                            .IgnoreQueryFilters()
                            .Where(ms => ms.SocialAccountId == account.Id && ms.ExternalMediaId != null)
                            .ToListAsync(stoppingToken);

                        foreach (var src in sources)
                        {
                            if (src.ExternalMediaId is not null && assetMap.TryGetValue(src.ExternalMediaId, out var latest))
                            {
                                src.CdnUrl = latest.MediaUrl;
                                src.CdnUrlExpiresAtUtc = DateTime.UtcNow.AddHours(12);
                                src.SyncStatus = latest.IsMediaUrlOmitted ? MediaSyncStatus.Unavailable : MediaSyncStatus.Ready;
                                src.LastSyncedAtUtc = DateTime.UtcNow;
                            }
                        }

                        account.LastSyncedAtUtc = DateTime.UtcNow;
                    }
                    catch (Exception ex)
                    {
                        logger.LogWarning(ex, "Scheduled social sync failed for account {AccountId}", account.Id);
                        account.Status = SocialAccountStatus.TokenExpiring;
                    }
                }

                await db.SaveChangesAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Error inside SocialMediaSyncWorker.");
            }
        }
    }
}
