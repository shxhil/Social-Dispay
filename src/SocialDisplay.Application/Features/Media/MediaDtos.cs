using FluentValidation;
using SocialDisplay.Application.Common.Models;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.Media;

public sealed record MediaItemDto(
    Guid Id,
    string Title,
    string? Caption,
    MediaType MediaType,
    MediaSourceType SourceType,
    MediaSyncStatus SyncStatus,
    string? SyncError,
    string? MediaUrl,
    string? ThumbnailUrl,
    string? Permalink,
    string? OriginalUrl,
    int DurationSeconds,
    int? Width,
    int? Height,
    bool HasAudio,
    bool IsActive,
    long? FileSizeBytes,
    string? MimeType,
    DateTime CreatedAtUtc);

public sealed record ImportMediaFromUrlRequest(
    string Url,
    string? Title,
    int? DurationSeconds);

public sealed record UpdateMediaItemRequest(
    string Title,
    string? Caption,
    int DurationSeconds,
    bool IsActive);

public sealed record MediaQueryParameters(
    int Page = 1,
    int PageSize = 24,
    MediaType? MediaType = null,
    MediaSourceType? SourceType = null,
    bool? IsActive = null,
    string? Search = null);

public sealed class ImportMediaFromUrlValidator : AbstractValidator<ImportMediaFromUrlRequest>
{
    public ImportMediaFromUrlValidator()
    {
        RuleFor(x => x.Url).NotEmpty().MaximumLength(1000)
            .Must(u => Uri.TryCreate(u, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp))
            .WithMessage("A valid HTTP/HTTPS URL is required.");
        RuleFor(x => x.Title).MaximumLength(160);
        RuleFor(x => x.DurationSeconds).InclusiveBetween(3, 300).When(x => x.DurationSeconds.HasValue);
    }
}

public sealed class UpdateMediaItemValidator : AbstractValidator<UpdateMediaItemRequest>
{
    public UpdateMediaItemValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(160);
        RuleFor(x => x.Caption).MaximumLength(1000);
        RuleFor(x => x.DurationSeconds).InclusiveBetween(3, 600);
    }
}
