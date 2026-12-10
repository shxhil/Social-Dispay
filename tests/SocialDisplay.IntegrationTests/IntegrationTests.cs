using Xunit;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SocialDisplay.Application.Features.Auth;
using SocialDisplay.Application.Features.Displays;
using SocialDisplay.Application.Features.Media;
using SocialDisplay.Application.Features.Playlists;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.IntegrationTests;

public sealed class SocialDisplayApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _tempRoot = Path.Combine(Path.GetTempPath(), $"sd-tests-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        Directory.CreateDirectory(_tempRoot);
        var dbPath = Path.Combine(_tempRoot, "test.db");
        var storagePath = Path.Combine(_tempRoot, "storage");

        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DatabaseProvider"] = "Sqlite",
                ["Database:AutoMigrate"] = "true",
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={dbPath}",
                ["Jwt:SecretKey"] = "integration-test-jwt-secret-minimum-32-characters!!",
                ["Storage:Provider"] = "Local",
                ["Storage:LocalRootPath"] = storagePath,
                ["Storage:SigningSecret"] = "integration-test-signing-secret-minimum-32-chars!!",
                ["Storage:PublicApiBaseUrl"] = "http://localhost"
            });
        });
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public new Task DisposeAsync()
    {
        try
        {
            if (Directory.Exists(_tempRoot))
            {
                Directory.Delete(_tempRoot, recursive: true);
            }
        }
        catch
        {
            // Best-effort cleanup of temp test directory
        }

        return base.DisposeAsync().AsTask();
    }
}

public sealed class EndToEndWorkflowTests(SocialDisplayApiFactory factory) : IClassFixture<SocialDisplayApiFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    private static readonly byte[] ValidPngBytes =
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
        0xDE
    ];

    [Fact]
    public async Task Auth_RefreshRotation_ReuseDetection_AndTenantIsolation_Work()
    {
        var clientA = factory.CreateClient();
        var clientB = factory.CreateClient();

        var regA = await RegisterAsync(clientA, "ownerA@cafe.test", "Cafe Aroma");
        var regB = await RegisterAsync(clientB, "ownerB@gym.test", "Iron Gym");

        // Owner A creates a playlist
        clientA.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", regA.AccessToken);
        var createPlaylist = await clientA.PostAsJsonAsync("/api/playlists",
            new CreatePlaylistRequest("Morning Specials", "Espresso deals"), JsonOptions);
        createPlaylist.EnsureSuccessStatusCode();
        var playlistA = await createPlaylist.Content.ReadFromJsonAsync<PlaylistDetailDto>(JsonOptions);
        Assert.NotNull(playlistA);

        // Owner B cannot read Owner A's playlist or see it in list
        clientB.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", regB.AccessToken);
        var getForbidden = await clientB.GetAsync($"/api/playlists/{playlistA!.Id}");
        Assert.Equal(HttpStatusCode.NotFound, getForbidden.StatusCode);

        // Refresh token rotation + reuse detection
        var refreshResp = await clientA.PostAsJsonAsync("/api/auth/refresh", new RefreshTokenRequest(regA.RefreshToken), JsonOptions);
        refreshResp.EnsureSuccessStatusCode();
        var rotated = await refreshResp.Content.ReadFromJsonAsync<AuthResponse>(JsonOptions);
        Assert.NotNull(rotated?.RefreshToken);
        Assert.NotEqual(regA.RefreshToken, rotated!.RefreshToken);

        // Reusing old refresh token must fail and revoke family
        var reuseClient = factory.CreateClient();
        var reuseResp = await reuseClient.PostAsJsonAsync("/api/auth/refresh", new RefreshTokenRequest(regA.RefreshToken), JsonOptions);
        Assert.Equal(HttpStatusCode.Unauthorized, reuseResp.StatusCode);

        var revokedFollowup = await reuseClient.PostAsJsonAsync("/api/auth/refresh", new RefreshTokenRequest(rotated.RefreshToken), JsonOptions);
        Assert.Equal(HttpStatusCode.Unauthorized, revokedFollowup.StatusCode);
    }

    [Fact]
    public async Task Upload_Playlist_Pairing_Manifest_AndStreamSecurity_WorkEndToEnd()
    {
        var client = factory.CreateClient();
        var auth = await RegisterAsync(client, $"media_{Guid.NewGuid():N}@store.test", "Retail Boutique");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);

        // 1. Reject spoofed .png with plain text bytes
        using (var badForm = new MultipartFormDataContent())
        {
            var badContent = new ByteArrayContent("not a real png"u8.ToArray());
            badContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            badForm.Add(badContent, "file", "fake.png");
            var badResp = await client.PostAsync("/api/media/upload", badForm);
            Assert.Equal(HttpStatusCode.BadRequest, badResp.StatusCode);
        }

        // 2. Upload valid PNG
        MediaItemDto? uploaded;
        using (var form = new MultipartFormDataContent())
        {
            var pngContent = new ByteArrayContent(ValidPngBytes);
            pngContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            form.Add(pngContent, "file", "summer-sale.png");
            form.Add(new StringContent("Summer Sale Banner"), "title");
            form.Add(new StringContent("12"), "durationSeconds");

            var uploadResp = await client.PostAsync("/api/media/upload", form);
            uploadResp.EnsureSuccessStatusCode();
            uploaded = await uploadResp.Content.ReadFromJsonAsync<MediaItemDto>(JsonOptions);
        }

        Assert.NotNull(uploaded);
        Assert.Equal("Summer Sale Banner", uploaded!.Title);

        // 3. Import valid Instagram Reel URL
        var urlResp = await client.PostAsJsonAsync("/api/media/from-url",
            new ImportMediaFromUrlRequest("https://www.instagram.com/reel/AbCdEf12345/", "Featured Reel", 20), JsonOptions);
        urlResp.EnsureSuccessStatusCode();

        // 4. Add uploaded item to default playlist
        var playlists = await client.GetFromJsonAsync<List<PlaylistSummaryDto>>("/api/playlists", JsonOptions);
        Assert.NotNull(playlists);
        var defaultPlaylist = playlists!.Single();

        var addResp = await client.PostAsJsonAsync($"/api/playlists/{defaultPlaylist.Id}/items",
            new AddPlaylistItemRequest(uploaded.Id, 15, true), JsonOptions);
        addResp.EnsureSuccessStatusCode();

        // 5. Register a Display and pair it
        var registerDisplayResp = await client.PostAsJsonAsync("/api/displays",
            new RegisterDisplayRequest("Lobby TV", "Front Window", DisplayOrientation.Landscape, AudioMode.UnmutedAfterActivation, 85, defaultPlaylist.Id),
            JsonOptions);
        registerDisplayResp.EnsureSuccessStatusCode();
        var regDisplay = await registerDisplayResp.Content.ReadFromJsonAsync<RegisterDisplayResponse>(JsonOptions);
        Assert.NotNull(regDisplay);

        var tvClient = factory.CreateClient();
        var pairResp = await tvClient.PostAsJsonAsync("/api/displays/pair",
            new PairDisplayRequest(regDisplay!.Display.DeviceCode, regDisplay.OneTimePairingCode), JsonOptions);
        pairResp.EnsureSuccessStatusCode();
        var paired = await pairResp.Content.ReadFromJsonAsync<PairDisplayResponse>(JsonOptions);
        Assert.NotNull(paired);

        // 6. Display token cannot access admin endpoints
        tvClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", paired!.DeviceToken);
        var forbiddenAdmin = await tvClient.GetAsync("/api/playlists");
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenAdmin.StatusCode);

        // 7. Display token fetches playback manifest and streams signed image
        var manifest = await tvClient.GetFromJsonAsync<PlaybackManifestDto>($"/api/displays/{paired.DeviceCode}/manifest", JsonOptions);
        Assert.NotNull(manifest);
        Assert.Single(manifest!.Items);
        var streamUrl = manifest.Items[0].MediaUrl!;
        var relativeStreamPath = new Uri(streamUrl).PathAndQuery;

        var streamResp = await tvClient.GetAsync(relativeStreamPath);
        streamResp.EnsureSuccessStatusCode();
        var streamedBytes = await streamResp.Content.ReadAsByteArrayAsync();
        Assert.Equal(ValidPngBytes, streamedBytes);

        // 8. Tampered signature must return 401
        var tamperedResp = await tvClient.GetAsync(relativeStreamPath + "00");
        Assert.Equal(HttpStatusCode.Unauthorized, tamperedResp.StatusCode);
    }

    private static async Task<AuthResponse> RegisterAsync(HttpClient client, string email, string businessName)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("Test Owner", email, "StrongPass123", businessName, "Cafe", "UTC"),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<AuthResponse>(JsonOptions))!;
    }
}
