using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Api.Hubs;

[Authorize(Policy = "DisplayOrUserAccess")]
public sealed class DisplayHub(ITenantContext tenantContext) : Hub
{
    public override async Task OnConnectedAsync()
    {
        if (tenantContext.BusinessId is { } businessId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, BusinessGroup(businessId));
        }

        if (tenantContext.IsDisplayDevice && tenantContext.DisplayDeviceId is { } deviceId)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, DeviceGroup(deviceId));
        }

        await base.OnConnectedAsync();
    }

    public static string BusinessGroup(Guid businessId) => $"business:{businessId:N}";
    public static string DeviceGroup(Guid deviceId) => $"device:{deviceId:N}";
}

public sealed class SignalRDisplayNotifier(IHubContext<DisplayHub> hubContext) : IDisplayNotifier
{
    public Task NotifyPlaylistUpdatedAsync(Guid businessId, Guid displayDeviceId, CancellationToken ct) =>
        hubContext.Clients.Group(DisplayHub.DeviceGroup(displayDeviceId))
            .SendAsync("PlaylistUpdated", new { displayDeviceId, timestampUtc = DateTime.UtcNow }, ct);

    public async Task NotifyDisplaysPlaylistUpdatedAsync(Guid businessId, IReadOnlyCollection<Guid> displayDeviceIds, CancellationToken ct)
    {
        foreach (var id in displayDeviceIds)
        {
            await NotifyPlaylistUpdatedAsync(businessId, id, ct);
        }
    }

    public Task SendRemoteCommandAsync(Guid displayDeviceId, string command, object? payload, CancellationToken ct) =>
        hubContext.Clients.Group(DisplayHub.DeviceGroup(displayDeviceId))
            .SendAsync("RemoteCommand", new { command, payload, timestampUtc = DateTime.UtcNow }, ct);

    public Task NotifyDisplayStatusChangedAsync(Guid businessId, Guid displayDeviceId, DisplayStatus status, DateTime? lastHeartbeatAtUtc, CancellationToken ct) =>
        hubContext.Clients.Group(DisplayHub.BusinessGroup(businessId))
            .SendAsync("DisplayStatusChanged", new { displayDeviceId, status = status.ToString(), lastHeartbeatAtUtc }, ct);
}
