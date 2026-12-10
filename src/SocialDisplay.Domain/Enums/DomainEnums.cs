namespace SocialDisplay.Domain.Enums;

public enum TenantRole
{
    Owner = 1,
    Admin = 2,
    Editor = 3,
    Viewer = 4
}

public enum SocialPlatform
{
    Instagram = 1,
    Facebook = 2,
    YouTube = 3
}

public enum SocialAccountStatus
{
    Connected = 1,
    TokenExpiring = 2,
    Disconnected = 3,
    Error = 4
}

public enum MediaSourceType
{
    UploadedFile = 1,
    InstagramGraphMedia = 2,
    InstagramOEmbedUrl = 3
}

public enum MediaSyncStatus
{
    Ready = 1,
    Syncing = 2,
    UrlExpired = 3,
    Unavailable = 4,
    Error = 5
}

public enum MediaType
{
    Image = 1,
    Video = 2,
    Embed = 3
}

public enum TransitionEffect
{
    Cut = 1,
    Fade = 2,
    Slide = 3
}

public enum DisplayOrientation
{
    Landscape = 1,
    Portrait = 2
}

public enum AudioMode
{
    Muted = 1,
    UnmutedAfterActivation = 2
}

public enum DisplayStatus
{
    PendingPairing = 1,
    Online = 2,
    Offline = 3,
    Suspended = 4
}

public enum SubscriptionStatus
{
    Active = 1,
    Trialing = 2,
    PastDue = 3,
    Canceled = 4
}

public enum PaymentStatus
{
    Pending = 1,
    Succeeded = 2,
    Failed = 3,
    Refunded = 4
}
