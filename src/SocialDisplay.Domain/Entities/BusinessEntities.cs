using SocialDisplay.Domain.Common;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Domain.Entities;

public sealed class Business : BaseEntity, ISoftDeletable
{
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string? Industry { get; set; }
    public string? LogoStorageKey { get; set; }
    public string PrimaryColor { get; set; } = "#6366F1";
    public string TimeZoneId { get; set; } = "UTC";
    public int DefaultDurationSeconds { get; set; } = 10;
    public TransitionEffect DefaultTransition { get; set; } = TransitionEffect.Fade;
    public AudioMode DefaultAudioMode { get; set; } = AudioMode.UnmutedAfterActivation;
    public int DefaultVolumePercent { get; set; } = 80;
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public ICollection<BusinessMember> Members { get; set; } = new List<BusinessMember>();
    public ICollection<SocialAccount> SocialAccounts { get; set; } = new List<SocialAccount>();
    public ICollection<MediaItem> MediaItems { get; set; } = new List<MediaItem>();
    public ICollection<Playlist> Playlists { get; set; } = new List<Playlist>();
    public ICollection<DisplayDevice> Displays { get; set; } = new List<DisplayDevice>();
    public ICollection<Subscription> Subscriptions { get; set; } = new List<Subscription>();
}

public sealed class BusinessMember : BaseEntity
{
    public Guid BusinessId { get; set; }
    public Guid UserId { get; set; }
    public TenantRole Role { get; set; } = TenantRole.Owner;
    public Guid? InvitedByUserId { get; set; }
    public bool IsActive { get; set; } = true;

    public Business Business { get; set; } = null!;
}

public sealed class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public Guid FamilyId { get; set; }
    public DateTime ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public Guid? ReplacedByTokenId { get; set; }
    public string? CreatedByIp { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public bool IsActive => RevokedAtUtc is null && ExpiresAtUtc > DateTime.UtcNow;
}
