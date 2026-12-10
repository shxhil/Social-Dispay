using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Infrastructure.SocialProviders.Instagram;

public sealed partial class InstagramMediaProvider(
    HttpClient httpClient,
    IOptions<InstagramOptions> options,
    ILogger<InstagramMediaProvider> logger) : ISocialMediaProvider
{
    private readonly InstagramOptions _options = options.Value;

    public SocialPlatform Platform => SocialPlatform.Instagram;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_options.AppId) &&
        !string.IsNullOrWhiteSpace(_options.AppSecret);

    public string BuildAuthorizationUrl(string state)
    {
        if (!IsConfigured)
        {
            throw new ExternalIntegrationException("Instagram integration credentials are not configured.", 400);
        }

        var redirect = Uri.EscapeDataString(_options.RedirectUri);
        var scope = Uri.EscapeDataString("instagram_business_basic");
        return $"https://www.instagram.com/oauth/authorize?enable_fb_login=0&force_authentication=1&client_id={_options.AppId}&redirect_uri={redirect}&response_type=code&scope={scope}&state={state}";
    }

    public async Task<SocialAuthTokenResult> ExchangeCodeAsync(string code, CancellationToken ct)
    {
        if (!IsConfigured)
        {
            throw new ExternalIntegrationException("Instagram integration credentials are not configured.", 400);
        }

        // 1. Exchange code for short-lived token
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = _options.AppId,
            ["client_secret"] = _options.AppSecret,
            ["grant_type"] = "authorization_code",
            ["redirect_uri"] = _options.RedirectUri,
            ["code"] = code
        });

        var shortResp = await httpClient.PostAsync("https://api.instagram.com/oauth/access_token", form, ct);
        if (!shortResp.IsSuccessStatusCode)
        {
            var err = await shortResp.Content.ReadAsStringAsync(ct);
            logger.LogWarning("Instagram OAuth code exchange failed: {StatusCode} {Body}", shortResp.StatusCode, err);
            throw new ExternalIntegrationException("Failed to exchange Instagram authorization code.");
        }

        var shortToken = await shortResp.Content.ReadFromJsonAsync<ShortLivedTokenResponse>(cancellationToken: ct)
            ?? throw new ExternalIntegrationException("Empty token response from Instagram.");

        // 2. Exchange short-lived token for 60-day long-lived token
        var longUrl = $"https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret={Uri.EscapeDataString(_options.AppSecret)}&access_token={Uri.EscapeDataString(shortToken.AccessToken)}";
        var longResp = await httpClient.GetFromJsonAsync<LongLivedTokenResponse>(longUrl, ct)
            ?? throw new ExternalIntegrationException("Failed to obtain long-lived Instagram access token.");

        // 3. Fetch profile identity (username + account_type)
        var profileUrl = $"https://graph.instagram.com/v21.0/me?fields=user_id,username,account_type&access_token={Uri.EscapeDataString(longResp.AccessToken)}";
        var profile = await httpClient.GetFromJsonAsync<InstagramProfileResponse>(profileUrl, ct)
            ?? throw new ExternalIntegrationException("Failed to fetch Instagram professional profile.");

        return new SocialAuthTokenResult(
            profile.UserId ?? shortToken.UserId.ToString(),
            profile.Username ?? $"ig_{shortToken.UserId}",
            profile.AccountType ?? "BUSINESS",
            longResp.AccessToken,
            DateTime.UtcNow.AddSeconds(longResp.ExpiresIn > 0 ? longResp.ExpiresIn : 5184000));
    }

    public async Task<SocialAuthTokenResult> RefreshTokenAsync(string rawAccessToken, CancellationToken ct)
    {
        var refreshUrl = $"https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token={Uri.EscapeDataString(rawAccessToken)}";
        var refreshed = await httpClient.GetFromJsonAsync<LongLivedTokenResponse>(refreshUrl, ct)
            ?? throw new ExternalIntegrationException("Failed to refresh Instagram token.");

        var profileUrl = $"https://graph.instagram.com/v21.0/me?fields=user_id,username,account_type&access_token={Uri.EscapeDataString(refreshed.AccessToken)}";
        var profile = await httpClient.GetFromJsonAsync<InstagramProfileResponse>(profileUrl, ct);

        return new SocialAuthTokenResult(
            profile?.UserId ?? string.Empty,
            profile?.Username ?? string.Empty,
            profile?.AccountType ?? "BUSINESS",
            refreshed.AccessToken,
            DateTime.UtcNow.AddSeconds(refreshed.ExpiresIn > 0 ? refreshed.ExpiresIn : 5184000));
    }

    public async Task<IReadOnlyList<SocialMediaAssetDto>> FetchAccountMediaAsync(
        string rawAccessToken,
        string externalAccountId,
        CancellationToken ct)
    {
        var target = string.IsNullOrWhiteSpace(externalAccountId) ? "me" : externalAccountId;
        var url = $"https://graph.instagram.com/v21.0/{Uri.EscapeDataString(target)}/media" +
                  $"?fields=id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp&limit=50" +
                  $"&access_token={Uri.EscapeDataString(rawAccessToken)}";

        var response = await httpClient.GetAsync(url, ct);
        if (!response.IsSuccessStatusCode)
        {
            var err = await response.Content.ReadAsStringAsync(ct);
            logger.LogWarning("Instagram Graph media fetch failed for account {AccountId}: {Status}", target, response.StatusCode);
            throw new ExternalIntegrationException($"Instagram API error ({(int)response.StatusCode}): {err}");
        }

        var payload = await response.Content.ReadFromJsonAsync<GraphMediaListResponse>(cancellationToken: ct);
        if (payload?.Data is null)
        {
            return [];
        }

        var results = new List<SocialMediaAssetDto>(payload.Data.Count);
        foreach (var item in payload.Data)
        {
            var mediaType = item.MediaType?.ToUpperInvariant() == "VIDEO" ? MediaType.Video : MediaType.Image;
            var isReel = string.Equals(item.MediaProductType, "REELS", StringComparison.OrdinalIgnoreCase);
            var omitted = string.IsNullOrWhiteSpace(item.MediaUrl);

            results.Add(new SocialMediaAssetDto(
                item.Id,
                mediaType,
                item.MediaUrl,
                item.ThumbnailUrl,
                item.Permalink,
                item.Caption,
                isReel,
                omitted));
        }

        return results;
    }

    public async Task<SocialUrlInspectResult> InspectMediaUrlAsync(string url, CancellationToken ct)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            (uri.Host != "instagram.com" && uri.Host != "www.instagram.com" && !uri.Host.EndsWith(".instagram.com", StringComparison.OrdinalIgnoreCase)))
        {
            return new SocialUrlInspectResult(false, MediaSourceType.InstagramOEmbedUrl, MediaType.Embed, url, null, null, null,
                "Please enter a valid Instagram post or Reel URL (e.g., https://www.instagram.com/reel/...).");
        }

        var match = InstagramPostRegex().Match(uri.AbsolutePath);
        if (!match.Success)
        {
            return new SocialUrlInspectResult(false, MediaSourceType.InstagramOEmbedUrl, MediaType.Embed, url, null, null, null,
                "Profile URLs cannot be scraped under Meta policies. Enter an individual Post (/p/...), Reel (/reel/...), or connect your Instagram Professional account.");
        }

        var kind = match.Groups["kind"].Value.ToLowerInvariant();
        var shortCode = match.Groups["code"].Value;
        var cleanUrl = $"https://www.instagram.com/{kind}/{shortCode}/";
        var isReel = kind is "reel" or "reels" or "tv";
        var titleSuggestion = isReel ? $"Instagram Reel ({shortCode})" : $"Instagram Post ({shortCode})";

        string? embedHtml = null;
        var warning = "Official Instagram embed mode: playback and sound depend on Instagram embed policies and require internet access on the screen. For full-screen native video + audio ads, upload the MP4 or connect an Instagram Professional account.";

        if (_options.EnableOEmbed && !string.IsNullOrWhiteSpace(_options.AppAccessToken))
        {
            try
            {
                var oembedUrl = $"https://graph.facebook.com/v22.0/instagram_oembed?url={Uri.EscapeDataString(cleanUrl)}&omitscript=true&access_token={Uri.EscapeDataString(_options.AppAccessToken)}";
                var resp = await httpClient.GetFromJsonAsync<OEmbedResponse>(oembedUrl, ct);
                embedHtml = resp?.Html;
            }
            catch (Exception ex)
            {
                logger.LogInformation(ex, "Instagram oEmbed lookup skipped or unavailable for {Url}", cleanUrl);
                warning = "Saved Instagram link. Live oEmbed preview unavailable (requires Meta oEmbed Read approval).";
            }
        }

        return new SocialUrlInspectResult(
            true,
            MediaSourceType.InstagramOEmbedUrl,
            MediaType.Embed,
            cleanUrl,
            shortCode,
            titleSuggestion,
            embedHtml,
            warning);
    }

    [GeneratedRegex(@"^/(?<kind>p|reel|reels|tv)/(?<code>[A-Za-z0-9_-]+)/?", RegexOptions.IgnoreCase)]
    private static partial Regex InstagramPostRegex();

    private sealed class ShortLivedTokenResponse
    {
        [JsonPropertyName("access_token")]
        public string AccessToken { get; set; } = string.Empty;

        [JsonPropertyName("user_id")]
        public long UserId { get; set; }
    }

    private sealed class LongLivedTokenResponse
    {
        [JsonPropertyName("access_token")]
        public string AccessToken { get; set; } = string.Empty;

        [JsonPropertyName("expires_in")]
        public int ExpiresIn { get; set; }
    }

    private sealed class InstagramProfileResponse
    {
        [JsonPropertyName("user_id")]
        public string? UserId { get; set; }

        [JsonPropertyName("username")]
        public string? Username { get; set; }

        [JsonPropertyName("account_type")]
        public string? AccountType { get; set; }
    }

    private sealed class GraphMediaListResponse
    {
        [JsonPropertyName("data")]
        public List<GraphMediaItem>? Data { get; set; }
    }

    private sealed class GraphMediaItem
    {
        [JsonPropertyName("id")]
        public string Id { get; set; } = string.Empty;

        [JsonPropertyName("caption")]
        public string? Caption { get; set; }

        [JsonPropertyName("media_type")]
        public string? MediaType { get; set; }

        [JsonPropertyName("media_product_type")]
        public string? MediaProductType { get; set; }

        [JsonPropertyName("media_url")]
        public string? MediaUrl { get; set; }

        [JsonPropertyName("permalink")]
        public string? Permalink { get; set; }

        [JsonPropertyName("thumbnail_url")]
        public string? ThumbnailUrl { get; set; }
    }

    private sealed class OEmbedResponse
    {
        [JsonPropertyName("html")]
        public string? Html { get; set; }
    }
}
