using Microsoft.EntityFrameworkCore;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Common.Interfaces;

public interface IAppDbContext
{
    DbSet<Business> Businesses { get; }
    DbSet<BusinessMember> BusinessMembers { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<SocialAccount> SocialAccounts { get; }
    DbSet<MediaSource> MediaSources { get; }
    DbSet<MediaItem> MediaItems { get; }
    DbSet<Playlist> Playlists { get; }
    DbSet<PlaylistItem> PlaylistItems { get; }
    DbSet<DisplayDevice> DisplayDevices { get; }
    DbSet<DisplayPlaylist> DisplayPlaylists { get; }
    DbSet<PlaybackSession> PlaybackSessions { get; }
    DbSet<Subscription> Subscriptions { get; }
    DbSet<Payment> Payments { get; }
    DbSet<AuditLog> AuditLogs { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

public interface ITenantContext
{
    Guid? BusinessId { get; }
    Guid? UserId { get; }
    TenantRole? Role { get; }
    Guid? DisplayDeviceId { get; }
    bool IsAuthenticatedUser { get; }
    bool IsDisplayDevice { get; }
    Guid RequireBusinessId();
    Guid RequireUserId();
    void EnsureRole(params TenantRole[] allowedRoles);
}

public sealed record AuthUserResult(Guid Id, string Email, string FullName, string? AvatarUrl);

public interface IAuthIdentityGateway
{
    Task<AuthUserResult> CreateUserAsync(string email, string password, string fullName, CancellationToken ct);
    Task<AuthUserResult?> ValidateCredentialsAsync(string email, string password, CancellationToken ct);
    Task<AuthUserResult?> FindUserByIdAsync(Guid userId, CancellationToken ct);
    Task<string?> GeneratePasswordResetTokenAsync(string email, CancellationToken ct);
    Task ResetPasswordAsync(string email, string token, string newPassword, CancellationToken ct);
    Task UpdateUserProfileAsync(Guid userId, string fullName, CancellationToken ct);
    string CreateAccessToken(AuthUserResult user, Guid businessId, TenantRole role);
    string CreateDeviceToken(DisplayDevice device);
    (string RawToken, string TokenHash) CreateOpaqueToken();
    string HashToken(string rawToken);
}

public sealed record StoredObjectResult(string StorageKey, long SizeBytes, string ContentType);

public interface IStorageService
{
    Task<StoredObjectResult> UploadAsync(Stream content, string storageKey, string contentType, CancellationToken ct);
    Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct);
    Task DeleteAsync(string storageKey, CancellationToken ct);
    Task<string> GetAccessibleUrlAsync(Guid mediaItemId, string storageKey, TimeSpan lifetime, CancellationToken ct);
}

public interface ITokenProtector
{
    string Protect(string plaintext);
    string Unprotect(string ciphertext);
}

public interface IDisplayNotifier
{
    Task NotifyPlaylistUpdatedAsync(Guid businessId, Guid displayDeviceId, CancellationToken ct);
    Task NotifyDisplaysPlaylistUpdatedAsync(Guid businessId, IReadOnlyCollection<Guid> displayDeviceIds, CancellationToken ct);
    Task SendRemoteCommandAsync(Guid displayDeviceId, string command, object? payload, CancellationToken ct);
    Task NotifyDisplayStatusChangedAsync(Guid businessId, Guid displayDeviceId, DisplayStatus status, DateTime? lastHeartbeatAtUtc, CancellationToken ct);
}
