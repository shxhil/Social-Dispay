using FluentValidation;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.Playlists;

public sealed record PlaylistSummaryDto(
    Guid Id,
    string Name,
    string? Description,
    TransitionEffect TransitionEffect,
    int DefaultItemDurationSeconds,
    bool LoopEnabled,
    bool IsActive,
    int ItemCount,
    int TotalDurationSeconds,
    DateTime? ScheduleStartUtc,
    DateTime? ScheduleEndUtc,
    int DaysOfWeekMask,
    string? DailyStartTime,
    string? DailyEndTime,
    DateTime UpdatedAtUtc);

public sealed record PlaylistItemDto(
    Guid Id,
    Guid MediaItemId,
    string Title,
    MediaType MediaType,
    MediaSourceType SourceType,
    string? MediaUrl,
    string? ThumbnailUrl,
    int SortOrder,
    int DefaultDurationSeconds,
    int? DurationOverrideSeconds,
    int EffectiveDurationSeconds,
    bool IsEnabled,
    bool HasAudio);

public sealed record PlaylistDetailDto(
    Guid Id,
    string Name,
    string? Description,
    TransitionEffect TransitionEffect,
    int DefaultItemDurationSeconds,
    bool LoopEnabled,
    bool IsActive,
    DateTime? ScheduleStartUtc,
    DateTime? ScheduleEndUtc,
    int DaysOfWeekMask,
    string? DailyStartTime,
    string? DailyEndTime,
    IReadOnlyList<PlaylistItemDto> Items,
    DateTime UpdatedAtUtc);

public sealed record CreatePlaylistRequest(
    string Name,
    string? Description,
    TransitionEffect TransitionEffect = TransitionEffect.Fade,
    int DefaultItemDurationSeconds = 10,
    bool LoopEnabled = true);

public sealed record UpdatePlaylistRequest(
    string Name,
    string? Description,
    TransitionEffect TransitionEffect,
    int DefaultItemDurationSeconds,
    bool LoopEnabled,
    bool IsActive,
    DateTime? ScheduleStartUtc,
    DateTime? ScheduleEndUtc,
    int DaysOfWeekMask,
    string? DailyStartTime,
    string? DailyEndTime);

public sealed record AddPlaylistItemRequest(
    Guid MediaItemId,
    int? DurationOverrideSeconds,
    bool IsEnabled = true);

public sealed record PlaylistItemOrderEntry(
    Guid PlaylistItemId,
    int SortOrder,
    int? DurationOverrideSeconds,
    bool IsEnabled);

public sealed record ReorderPlaylistItemsRequest(IReadOnlyList<PlaylistItemOrderEntry> Items);

public sealed class CreatePlaylistValidator : AbstractValidator<CreatePlaylistRequest>
{
    public CreatePlaylistValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Description).MaximumLength(400);
        RuleFor(x => x.DefaultItemDurationSeconds).InclusiveBetween(3, 300);
    }
}

public sealed class UpdatePlaylistValidator : AbstractValidator<UpdatePlaylistRequest>
{
    public UpdatePlaylistValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Description).MaximumLength(400);
        RuleFor(x => x.DefaultItemDurationSeconds).InclusiveBetween(3, 300);
        RuleFor(x => x.DaysOfWeekMask).InclusiveBetween(0, 127);
        RuleFor(x => x.DailyStartTime).Matches(@"^([01]\d|2[0-3]):[0-5]\d$").When(x => !string.IsNullOrWhiteSpace(x.DailyStartTime));
        RuleFor(x => x.DailyEndTime).Matches(@"^([01]\d|2[0-3]):[0-5]\d$").When(x => !string.IsNullOrWhiteSpace(x.DailyEndTime));
        RuleFor(x => x.ScheduleEndUtc).GreaterThan(x => x.ScheduleStartUtc!.Value)
            .When(x => x.ScheduleStartUtc.HasValue && x.ScheduleEndUtc.HasValue);
    }
}

public sealed class AddPlaylistItemValidator : AbstractValidator<AddPlaylistItemRequest>
{
    public AddPlaylistItemValidator()
    {
        RuleFor(x => x.MediaItemId).NotEmpty();
        RuleFor(x => x.DurationOverrideSeconds).InclusiveBetween(3, 600).When(x => x.DurationOverrideSeconds.HasValue);
    }
}

public sealed class ReorderPlaylistItemsValidator : AbstractValidator<ReorderPlaylistItemsRequest>
{
    public ReorderPlaylistItemsValidator()
    {
        RuleFor(x => x.Items).NotNull();
        RuleForEach(x => x.Items).ChildRules(item =>
        {
            item.RuleFor(i => i.PlaylistItemId).NotEmpty();
            item.RuleFor(i => i.SortOrder).GreaterThanOrEqualTo(0);
            item.RuleFor(i => i.DurationOverrideSeconds).InclusiveBetween(3, 600).When(i => i.DurationOverrideSeconds.HasValue);
        });
    }
}
