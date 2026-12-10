using SocialDisplay.Domain.Common;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Domain.Entities;

public sealed class Playlist : BaseEntity, ITenantEntity, ISoftDeletable
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public TransitionEffect TransitionEffect { get; set; } = TransitionEffect.Fade;
    public int DefaultItemDurationSeconds { get; set; } = 10;
    public bool LoopEnabled { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public DateTime? ScheduleStartUtc { get; set; }
    public DateTime? ScheduleEndUtc { get; set; }
    /// <summary>Bitmask of DayOfWeek (Sun=1, Mon=2, Tue=4, Wed=8, Thu=16, Fri=32, Sat=64); 127 = every day.</summary>
    public int DaysOfWeekMask { get; set; } = 127;
    public string? DailyStartTime { get; set; }
    public string? DailyEndTime { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public Business Business { get; set; } = null!;
    public ICollection<PlaylistItem> Items { get; set; } = new List<PlaylistItem>();
    public ICollection<DisplayPlaylist> DisplayAssignments { get; set; } = new List<DisplayPlaylist>();
}

public sealed class PlaylistItem : BaseEntity
{
    public Guid PlaylistId { get; set; }
    public Guid MediaItemId { get; set; }
    public int SortOrder { get; set; }
    public int? DurationOverrideSeconds { get; set; }
    public bool IsEnabled { get; set; } = true;

    public Playlist Playlist { get; set; } = null!;
    public MediaItem MediaItem { get; set; } = null!;
}

public sealed class DisplayDevice : BaseEntity, ITenantEntity, ISoftDeletable
{
    public Guid BusinessId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Location { get; set; }
    public string DeviceCode { get; set; } = string.Empty;
    public string? PairingCodeHash { get; set; }
    public DateTime? PairingExpiresAtUtc { get; set; }
    public string? DeviceTokenHash { get; set; }
    public DisplayOrientation Orientation { get; set; } = DisplayOrientation.Landscape;
    public AudioMode AudioMode { get; set; } = AudioMode.UnmutedAfterActivation;
    public int VolumePercent { get; set; } = 80;
    public DisplayStatus Status { get; set; } = DisplayStatus.PendingPairing;
    public DateTime? LastHeartbeatAtUtc { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public Business Business { get; set; } = null!;
    public ICollection<DisplayPlaylist> PlaylistAssignments { get; set; } = new List<DisplayPlaylist>();
    public ICollection<PlaybackSession> PlaybackSessions { get; set; } = new List<PlaybackSession>();
}

public sealed class DisplayPlaylist : BaseEntity
{
    public Guid DisplayDeviceId { get; set; }
    public Guid PlaylistId { get; set; }
    public int Priority { get; set; }
    public bool IsDefault { get; set; }
    public DateTime? StartsAtUtc { get; set; }
    public DateTime? EndsAtUtc { get; set; }

    public DisplayDevice DisplayDevice { get; set; } = null!;
    public Playlist Playlist { get; set; } = null!;
}

public sealed class PlaybackSession : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid DisplayDeviceId { get; set; }
    public Guid? PlaylistId { get; set; }
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? EndedAtUtc { get; set; }
    public int ItemsPlayedCount { get; set; }
    public int ErrorCount { get; set; }
    public string? ClientUserAgent { get; set; }
    public string? IpAddress { get; set; }

    public DisplayDevice DisplayDevice { get; set; } = null!;
    public Playlist? Playlist { get; set; }
}
