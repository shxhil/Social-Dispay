using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Infrastructure.Identity;

namespace SocialDisplay.Infrastructure.Persistence.Configurations;

public sealed class BusinessConfiguration : IEntityTypeConfiguration<Business>
{
    public void Configure(EntityTypeBuilder<Business> builder)
    {
        builder.ToTable("businesses");
        builder.HasKey(b => b.Id);
        builder.Property(b => b.Name).HasMaxLength(120).IsRequired();
        builder.Property(b => b.Slug).HasMaxLength(140).IsRequired();
        builder.Property(b => b.Industry).HasMaxLength(80);
        builder.Property(b => b.LogoStorageKey).HasMaxLength(300);
        builder.Property(b => b.PrimaryColor).HasMaxLength(16).IsRequired();
        builder.Property(b => b.TimeZoneId).HasMaxLength(100).IsRequired();
        builder.HasIndex(b => b.Slug).IsUnique();
    }
}

public sealed class BusinessMemberConfiguration : IEntityTypeConfiguration<BusinessMember>
{
    public void Configure(EntityTypeBuilder<BusinessMember> builder)
    {
        builder.ToTable("business_members");
        builder.HasKey(m => m.Id);
        builder.HasIndex(m => new { m.BusinessId, m.UserId }).IsUnique();
        builder.HasOne(m => m.Business).WithMany(b => b.Members).HasForeignKey(m => m.BusinessId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.ToTable("refresh_tokens");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.TokenHash).HasMaxLength(128).IsRequired();
        builder.Property(t => t.CreatedByIp).HasMaxLength(64);
        builder.HasIndex(t => t.TokenHash).IsUnique();
        builder.HasIndex(t => new { t.UserId, t.FamilyId });
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class SocialAccountConfiguration : IEntityTypeConfiguration<SocialAccount>
{
    public void Configure(EntityTypeBuilder<SocialAccount> builder)
    {
        builder.ToTable("social_accounts");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.ExternalAccountId).HasMaxLength(128).IsRequired();
        builder.Property(s => s.Username).HasMaxLength(120).IsRequired();
        builder.Property(s => s.AccountType).HasMaxLength(40).IsRequired();
        builder.Property(s => s.EncryptedAccessToken).HasMaxLength(4000).IsRequired();
        builder.HasIndex(s => new { s.BusinessId, s.Platform, s.ExternalAccountId });
        builder.HasOne(s => s.Business).WithMany(b => b.SocialAccounts).HasForeignKey(s => s.BusinessId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class MediaSourceConfiguration : IEntityTypeConfiguration<MediaSource>
{
    public void Configure(EntityTypeBuilder<MediaSource> builder)
    {
        builder.ToTable("media_sources");
        builder.HasKey(ms => ms.Id);
        builder.Property(ms => ms.ExternalMediaId).HasMaxLength(128);
        builder.Property(ms => ms.OriginalUrl).HasMaxLength(1000);
        builder.Property(ms => ms.Permalink).HasMaxLength(1000);
        builder.Property(ms => ms.StorageKey).HasMaxLength(500);
        builder.Property(ms => ms.OriginalFileName).HasMaxLength(260);
        builder.Property(ms => ms.MimeType).HasMaxLength(120);
        builder.Property(ms => ms.CdnUrl).HasMaxLength(2000);
        builder.Property(ms => ms.SyncError).HasMaxLength(500);
        builder.HasIndex(ms => new { ms.BusinessId, ms.SourceType });
        builder.HasIndex(ms => new { ms.SocialAccountId, ms.ExternalMediaId });
        builder.HasOne(ms => ms.SocialAccount).WithMany(sa => sa.MediaSources).HasForeignKey(ms => ms.SocialAccountId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class MediaItemConfiguration : IEntityTypeConfiguration<MediaItem>
{
    public void Configure(EntityTypeBuilder<MediaItem> builder)
    {
        builder.ToTable("media_items");
        builder.HasKey(m => m.Id);
        builder.Property(m => m.Title).HasMaxLength(160).IsRequired();
        builder.Property(m => m.Caption).HasMaxLength(2000);
        builder.Property(m => m.ThumbnailStorageKey).HasMaxLength(500);
        builder.Property(m => m.ThumbnailUrl).HasMaxLength(2000);
        builder.HasIndex(m => new { m.BusinessId, m.IsDeleted, m.CreatedAtUtc });
        builder.HasOne(m => m.Business).WithMany(b => b.MediaItems).HasForeignKey(m => m.BusinessId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(m => m.MediaSource).WithMany(ms => ms.MediaItems).HasForeignKey(m => m.MediaSourceId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PlaylistConfiguration : IEntityTypeConfiguration<Playlist>
{
    public void Configure(EntityTypeBuilder<Playlist> builder)
    {
        builder.ToTable("playlists");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Name).HasMaxLength(120).IsRequired();
        builder.Property(p => p.Description).HasMaxLength(400);
        builder.Property(p => p.DailyStartTime).HasMaxLength(8);
        builder.Property(p => p.DailyEndTime).HasMaxLength(8);
        builder.HasIndex(p => new { p.BusinessId, p.IsDeleted, p.IsActive });
        builder.HasOne(p => p.Business).WithMany(b => b.Playlists).HasForeignKey(p => p.BusinessId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PlaylistItemConfiguration : IEntityTypeConfiguration<PlaylistItem>
{
    public void Configure(EntityTypeBuilder<PlaylistItem> builder)
    {
        builder.ToTable("playlist_items");
        builder.HasKey(pi => pi.Id);
        builder.HasIndex(pi => new { pi.PlaylistId, pi.SortOrder });
        builder.HasOne(pi => pi.Playlist).WithMany(p => p.Items).HasForeignKey(pi => pi.PlaylistId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(pi => pi.MediaItem).WithMany(m => m.PlaylistItems).HasForeignKey(pi => pi.MediaItemId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DisplayDeviceConfiguration : IEntityTypeConfiguration<DisplayDevice>
{
    public void Configure(EntityTypeBuilder<DisplayDevice> builder)
    {
        builder.ToTable("display_devices");
        builder.HasKey(d => d.Id);
        builder.Property(d => d.Name).HasMaxLength(120).IsRequired();
        builder.Property(d => d.Location).HasMaxLength(160);
        builder.Property(d => d.DeviceCode).HasMaxLength(24).IsRequired();
        builder.Property(d => d.PairingCodeHash).HasMaxLength(128);
        builder.Property(d => d.DeviceTokenHash).HasMaxLength(128);
        builder.HasIndex(d => d.DeviceCode).IsUnique();
        builder.HasIndex(d => new { d.BusinessId, d.IsDeleted, d.Status });
        builder.HasOne(d => d.Business).WithMany(b => b.Displays).HasForeignKey(d => d.BusinessId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DisplayPlaylistConfiguration : IEntityTypeConfiguration<DisplayPlaylist>
{
    public void Configure(EntityTypeBuilder<DisplayPlaylist> builder)
    {
        builder.ToTable("display_playlists");
        builder.HasKey(dp => dp.Id);
        builder.HasIndex(dp => new { dp.DisplayDeviceId, dp.Priority });
        builder.HasOne(dp => dp.DisplayDevice).WithMany(d => d.PlaylistAssignments).HasForeignKey(dp => dp.DisplayDeviceId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(dp => dp.Playlist).WithMany(p => p.DisplayAssignments).HasForeignKey(dp => dp.PlaylistId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PlaybackSessionConfiguration : IEntityTypeConfiguration<PlaybackSession>
{
    public void Configure(EntityTypeBuilder<PlaybackSession> builder)
    {
        builder.ToTable("playback_sessions");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.ClientUserAgent).HasMaxLength(500);
        builder.Property(s => s.IpAddress).HasMaxLength(64);
        builder.HasIndex(s => new { s.BusinessId, s.StartedAtUtc });
        builder.HasIndex(s => new { s.DisplayDeviceId, s.EndedAtUtc });
        builder.HasOne(s => s.DisplayDevice).WithMany(d => d.PlaybackSessions).HasForeignKey(s => s.DisplayDeviceId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(s => s.Playlist).WithMany().HasForeignKey(s => s.PlaylistId).OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class SubscriptionAndPaymentConfiguration :
    IEntityTypeConfiguration<Subscription>,
    IEntityTypeConfiguration<Payment>,
    IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<Subscription> builder)
    {
        builder.ToTable("subscriptions");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.PlanCode).HasMaxLength(40).IsRequired();
        builder.HasIndex(s => s.BusinessId);
        builder.HasOne(s => s.Business).WithMany(b => b.Subscriptions).HasForeignKey(s => s.BusinessId).OnDelete(DeleteBehavior.Cascade);
    }

    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        builder.ToTable("payments");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Currency).HasMaxLength(8).IsRequired();
        builder.Property(p => p.ProviderReference).HasMaxLength(160);
        builder.HasIndex(p => new { p.BusinessId, p.CreatedAtUtc });
        builder.HasOne(p => p.Subscription).WithMany(s => s.Payments).HasForeignKey(p => p.SubscriptionId).OnDelete(DeleteBehavior.Cascade);
    }

    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("audit_logs");
        builder.HasKey(a => a.Id);
        builder.Property(a => a.Action).HasMaxLength(80).IsRequired();
        builder.Property(a => a.EntityType).HasMaxLength(80).IsRequired();
        builder.Property(a => a.EntityId).HasMaxLength(80);
        builder.Property(a => a.Summary).HasMaxLength(500).IsRequired();
        builder.Property(a => a.IpAddress).HasMaxLength(64);
        builder.HasIndex(a => new { a.BusinessId, a.CreatedAtUtc });
    }
}
