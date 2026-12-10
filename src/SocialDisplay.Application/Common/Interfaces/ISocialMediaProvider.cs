using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Common.Interfaces;

public sealed record SocialAuthTokenResult(
    string ExternalAccountId,
    string Username,
    string AccountType,
    string AccessToken,
    DateTime? ExpiresAtUtc);

public sealed record SocialMediaAssetDto(
    string ExternalMediaId,
    MediaType MediaType,
    string? MediaUrl,
    string? ThumbnailUrl,
    string? Permalink,
    string? Caption,
    bool IsReel,
    bool IsMediaUrlOmitted);

public sealed record SocialUrlInspectResult(
    bool IsValid,
    MediaSourceType SourceType,
    MediaType MediaType,
    string NormalizedUrl,
    string? ExternalMediaId,
    string? TitleSuggestion,
    string? EmbedHtml,
    string? WarningMessage);

public interface ISocialMediaProvider
{
    SocialPlatform Platform { get; }
    bool IsConfigured { get; }
    string BuildAuthorizationUrl(string state);
    Task<SocialAuthTokenResult> ExchangeCodeAsync(string code, CancellationToken ct);
    Task<SocialAuthTokenResult> RefreshTokenAsync(string rawAccessToken, CancellationToken ct);
    Task<IReadOnlyList<SocialMediaAssetDto>> FetchAccountMediaAsync(string rawAccessToken, string externalAccountId, CancellationToken ct);
    Task<SocialUrlInspectResult> InspectMediaUrlAsync(string url, CancellationToken ct);
}
