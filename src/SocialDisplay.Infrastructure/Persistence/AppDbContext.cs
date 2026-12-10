using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Infrastructure.Identity;

namespace SocialDisplay.Infrastructure.Persistence;

public sealed class AppDbContext(
    DbContextOptions<AppDbContext> options,
    ITenantContext tenantContext)
    : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>(options), IAppDbContext
{
    public DbSet<Business> Businesses => Set<Business>();
    public DbSet<BusinessMember> BusinessMembers => Set<BusinessMember>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<SocialAccount> SocialAccounts => Set<SocialAccount>();
    public DbSet<MediaSource> MediaSources => Set<MediaSource>();
    public DbSet<MediaItem> MediaItems => Set<MediaItem>();
    public DbSet<Playlist> Playlists => Set<Playlist>();
    public DbSet<PlaylistItem> PlaylistItems => Set<PlaylistItem>();
    public DbSet<DisplayDevice> DisplayDevices => Set<DisplayDevice>();
    public DbSet<DisplayPlaylist> DisplayPlaylists => Set<DisplayPlaylist>();
    public DbSet<PlaybackSession> PlaybackSessions => Set<PlaybackSession>();
    public DbSet<Subscription> Subscriptions => Set<Subscription>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);

        // Multi-tenant + soft-delete isolation
        builder.Entity<Business>().HasQueryFilter(b => !b.IsDeleted);
        builder.Entity<BusinessMember>().HasQueryFilter(bm =>
            bm.IsActive && !bm.Business.IsDeleted &&
            (tenantContext.BusinessId == null || bm.BusinessId == tenantContext.BusinessId));

        builder.Entity<SocialAccount>().HasQueryFilter(sa =>
            !sa.IsDeleted && (tenantContext.BusinessId == null || sa.BusinessId == tenantContext.BusinessId));

        builder.Entity<MediaSource>().HasQueryFilter(ms =>
            tenantContext.BusinessId == null || ms.BusinessId == tenantContext.BusinessId);

        builder.Entity<MediaItem>().HasQueryFilter(mi =>
            !mi.IsDeleted && (tenantContext.BusinessId == null || mi.BusinessId == tenantContext.BusinessId));

        builder.Entity<Playlist>().HasQueryFilter(p =>
            !p.IsDeleted && (tenantContext.BusinessId == null || p.BusinessId == tenantContext.BusinessId));

        builder.Entity<PlaylistItem>().HasQueryFilter(pi =>
            !pi.Playlist.IsDeleted && !pi.MediaItem.IsDeleted &&
            (tenantContext.BusinessId == null || pi.Playlist.BusinessId == tenantContext.BusinessId));

        builder.Entity<DisplayDevice>().HasQueryFilter(d =>
            !d.IsDeleted && (tenantContext.BusinessId == null || d.BusinessId == tenantContext.BusinessId));

        builder.Entity<DisplayPlaylist>().HasQueryFilter(dp =>
            !dp.DisplayDevice.IsDeleted && !dp.Playlist.IsDeleted &&
            (tenantContext.BusinessId == null || dp.DisplayDevice.BusinessId == tenantContext.BusinessId));

        builder.Entity<PlaybackSession>().HasQueryFilter(ps =>
            !ps.DisplayDevice.IsDeleted &&
            (tenantContext.BusinessId == null || ps.BusinessId == tenantContext.BusinessId));

        builder.Entity<Subscription>().HasQueryFilter(s =>
            !s.Business.IsDeleted && (tenantContext.BusinessId == null || s.BusinessId == tenantContext.BusinessId));

        builder.Entity<Payment>().HasQueryFilter(p =>
            !p.Subscription.Business.IsDeleted &&
            (tenantContext.BusinessId == null || p.BusinessId == tenantContext.BusinessId));

        builder.Entity<AuditLog>().HasQueryFilter(a =>
            tenantContext.BusinessId == null || a.BusinessId == tenantContext.BusinessId);
    }
}
