using Xunit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Features.Playlists;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Infrastructure.Identity;
using SocialDisplay.Infrastructure.SocialProviders.Instagram;
using SocialDisplay.Infrastructure.Storage;

namespace SocialDisplay.UnitTests;

public sealed class DomainAndSecurityTests
{
    [Fact]
    public void GenerateSlug_NormalizesAndFallbackWorks()
    {
        Assert.Equal("bella-cafe-nyc", DomainHelpers.GenerateSlug("  Bella Café! NYC  "));
        Assert.StartsWith("business-", DomainHelpers.GenerateSlug("!!!"));
    }

    [Fact]
    public void SignedStreamUrl_VerifiesValidAndRejectsExpiredOrTampered()
    {
        const string secret = "unit-test-secret-at-least-32-chars!!";
        const string key = "tenants/1/media/ad.mp4";
        var futureExp = DateTimeOffset.UtcNow.AddMinutes(10).ToUnixTimeSeconds();
        var sig = SignedStreamUrlHelper.Sign(key, futureExp, secret);

        Assert.True(SignedStreamUrlHelper.Verify(key, futureExp, sig, secret));
        Assert.False(SignedStreamUrlHelper.Verify("tenants/2/media/ad.mp4", futureExp, sig, secret));

        var pastExp = DateTimeOffset.UtcNow.AddSeconds(-5).ToUnixTimeSeconds();
        var expiredSig = SignedStreamUrlHelper.Sign(key, pastExp, secret);
        Assert.False(SignedStreamUrlHelper.Verify(key, pastExp, expiredSig, secret));
    }

    [Fact]
    public void AesGcmTokenProtector_RoundTripsAndRejectsTampering()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:SecretKey"] = "unit-test-jwt-secret-key-minimum-32-characters"
            })
            .Build();

        var protector = new AesGcmTokenProtector(config);
        const string raw = "IGQVJXYz123456789_secret_token";
        var cipher = protector.Protect(raw);

        Assert.NotEqual(raw, cipher);
        Assert.Equal(raw, protector.Unprotect(cipher));
        Assert.ThrowsAny<Exception>(() => protector.Unprotect(cipher[..^4] + "AAAA"));
    }

    [Fact]
    public async Task InstagramUrlInspector_RejectsProfileUrl_AndAcceptsReelUrl()
    {
        var provider = new InstagramMediaProvider(
            new HttpClient(),
            Options.Create(new InstagramOptions()),
            NullLogger<InstagramMediaProvider>.Instance);

        var profileResult = await provider.InspectMediaUrlAsync("https://www.instagram.com/somebrand/", CancellationToken.None);
        Assert.False(profileResult.IsValid);
        Assert.Contains("Profile URLs", profileResult.WarningMessage);

        var reelResult = await provider.InspectMediaUrlAsync("https://www.instagram.com/reel/CxYz123AbC/?igsh=foo", CancellationToken.None);
        Assert.True(reelResult.IsValid);
        Assert.Equal(MediaSourceType.InstagramOEmbedUrl, reelResult.SourceType);
        Assert.Equal("https://www.instagram.com/reel/CxYz123AbC/", reelResult.NormalizedUrl);
        Assert.Equal("CxYz123AbC", reelResult.ExternalMediaId);
    }
}

public sealed class PlaylistScheduleEvaluatorTests
{
    [Fact]
    public void SelectActiveAssignment_PicksHigherPriorityScheduleOverDefault()
    {
        var defaultPlaylist = new Playlist { Id = Guid.NewGuid(), Name = "All Day", IsActive = true, DaysOfWeekMask = 127 };
        var lunchPlaylist = new Playlist
        {
            Id = Guid.NewGuid(),
            Name = "Lunch Promo",
            IsActive = true,
            DaysOfWeekMask = 127,
            DailyStartTime = "11:00",
            DailyEndTime = "14:00"
        };

        var assignments = new List<DisplayPlaylist>
        {
            new() { Playlist = defaultPlaylist, PlaylistId = defaultPlaylist.Id, Priority = 0, IsDefault = true },
            new() { Playlist = lunchPlaylist, PlaylistId = lunchPlaylist.Id, Priority = 10, IsDefault = false }
        };

        var noonUtc = new DateTime(2026, 6, 10, 12, 30, 0, DateTimeKind.Utc);
        var selectedNoon = PlaylistScheduleEvaluator.SelectActiveAssignment(assignments, "UTC", noonUtc);
        Assert.Equal(lunchPlaylist.Id, selectedNoon?.PlaylistId);

        var eveningUtc = new DateTime(2026, 6, 10, 19, 0, 0, DateTimeKind.Utc);
        var selectedEvening = PlaylistScheduleEvaluator.SelectActiveAssignment(assignments, "UTC", eveningUtc);
        Assert.Equal(defaultPlaylist.Id, selectedEvening?.PlaylistId);
    }

    [Fact]
    public void SelectActiveAssignment_HandlesCrossMidnightWindow()
    {
        var nightPlaylist = new Playlist
        {
            Id = Guid.NewGuid(),
            Name = "Late Night",
            IsActive = true,
            DaysOfWeekMask = 127,
            DailyStartTime = "22:00",
            DailyEndTime = "04:00"
        };

        var assignments = new List<DisplayPlaylist>
        {
            new() { Playlist = nightPlaylist, PlaylistId = nightPlaylist.Id, Priority = 5 }
        };

        var at11Pm = new DateTime(2026, 6, 10, 23, 15, 0, DateTimeKind.Utc);
        var at2Am = new DateTime(2026, 6, 11, 2, 0, 0, DateTimeKind.Utc);
        var atNoon = new DateTime(2026, 6, 11, 12, 0, 0, DateTimeKind.Utc);

        Assert.NotNull(PlaylistScheduleEvaluator.SelectActiveAssignment(assignments, "UTC", at11Pm));
        Assert.NotNull(PlaylistScheduleEvaluator.SelectActiveAssignment(assignments, "UTC", at2Am));
        Assert.Null(PlaylistScheduleEvaluator.SelectActiveAssignment(assignments, "UTC", atNoon));
    }
}
