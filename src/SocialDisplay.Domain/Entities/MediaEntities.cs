using SocialDisplay.Domain.Common;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Domain.Entities;

public sealed class SocialAccount : BaseEntity, ITenantEntity, ISoftDeletable
{
    public Guid BusinessId { get; set; }
    public SocialPlatform Platform { get; set; } = SocialPlatform.Instagram;
    public string ExternalAccountId { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string AccountType { get; set; } = "BUSINESS";
    public string EncryptedAccessToken { get; set; } = string.Empty;
    public DateTime? TokenExpiresAtUtc { get; set; }
    public SocialAccountStatus Status { get; set; } = SocialAccountStatus.Connected;
    public DateTime? LastSyncedAtUtc { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public Business Business { get; set; } = null!;
    public ICollection<MediaSource> MediaSources { get; set; } = new List<MediaSource>();
}

public sealed class MediaSource : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid? SocialAccountId { get; set; }
    public MediaSourceType SourceType { get; set; }
    public string? ExternalMediaId { get; set; }
    public string? OriginalUrl { get; set; }
    public string? Permalink { get; set; }
    public string? StorageKey { get; set; }
    public string? OriginalFileName { get; set; }
    public string? MimeType { get; set; }
    public long? FileSizeBytes { get; set; }
    public string? CdnUrl { get; set; }
    public DateTime? CdnUrlExpiresAtUtc { get; set; }
    public MediaSyncStatus SyncStatus { get; set; } = MediaSyncStatus.Ready;
    public string? SyncError { get; set; }
    public DateTime? LastSyncedAtUtc { get; set; }

    public SocialAccount? SocialAccount { get; set; }
    public ICollection<MediaItem> MediaItems { get; set; } = new List<MediaItem>();
}

public sealed class MediaItem : BaseEntity, ITenantEntity, ISoftDeletable
{
    public Guid BusinessId { get; set; }
    public Guid MediaSourceId { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Caption { get; set; }
    public MediaType MediaType { get; set; }
    public string? ThumbnailStorageKey { get; set; }
    public string? ThumbnailUrl { get; set; }
    public int DurationSeconds { get; set; } = 10;
    public int? Width { get; set; }
    public int? Height { get; set; }
    public bool HasAudio { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }

    public Business Business { get; set; } = null!;
    public MediaSource MediaSource { get; set; } = null!;
    public ICollection<PlaylistItem> PlaylistItems { get; set; } = new List<PlaylistItem>();
}
