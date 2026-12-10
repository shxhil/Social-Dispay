using FluentValidation;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.Displays;

public sealed record DisplayPlaylistAssignmentDto(
    Guid PlaylistId,
    string PlaylistName,
    int Priority,
    bool IsDefault,
    DateTime? StartsAtUtc,
    DateTime? EndsAtUtc);

public sealed record DisplayDeviceDto(
    Guid Id,
    string Name,
    string? Location,
    string DeviceCode,
    DisplayOrientation Orientation,
    AudioMode AudioMode,
    int VolumePercent,
    DisplayStatus Status,
    DateTime? LastHeartbeatAtUtc,
    DateTime CreatedAtUtc,
    IReadOnlyList<DisplayPlaylistAssignmentDto> AssignedPlaylists);

public sealed record RegisterDisplayResponse(
    DisplayDeviceDto Display,
    string OneTimePairingCode,
    DateTime PairingExpiresAtUtc,
    string DisplayRoutePath);

public sealed record RegisterDisplayRequest(
    string Name,
    string? Location,
    DisplayOrientation Orientation = DisplayOrientation.Landscape,
    AudioMode AudioMode = AudioMode.UnmutedAfterActivation,
    int VolumePercent = 80,
    Guid? DefaultPlaylistId = null);

public sealed record AssignPlaylistInput(
    Guid PlaylistId,
    int Priority,
    bool IsDefault,
    DateTime? StartsAtUtc,
    DateTime? EndsAtUtc);

public sealed record UpdateDisplayRequest(
    string Name,
    string? Location,
    DisplayOrientation Orientation,
    AudioMode AudioMode,
    int VolumePercent,
    IReadOnlyList<AssignPlaylistInput>? PlaylistAssignments);

public sealed record PairDisplayRequest(string DeviceCode, string PairingCode);

public sealed record PairDisplayResponse(
    Guid DisplayDeviceId,
    Guid BusinessId,
    string DeviceCode,
    string DeviceName,
    string DeviceToken);

public sealed record DisplayCommandRequest(string Command, int? VolumePercent = null);

public sealed record DisplayTelemetryRequest(
    Guid? PlaylistId,
    int ItemsPlayedDelta,
    int ErrorDelta,
    string? LastErrorMessage);

public sealed record PlaybackItemManifestDto(
    Guid PlaylistItemId,
    Guid MediaItemId,
    string Title,
    MediaType MediaType,
    MediaSourceType SourceType,
    string? MediaUrl,
    string? Permalink,
    string? ThumbnailUrl,
    int DurationSeconds,
    bool HasAudio);

public sealed record PlaybackManifestDto(
    Guid DisplayDeviceId,
    string DeviceCode,
    string DisplayName,
    string BusinessName,
    string? BusinessLogoUrl,
    string PrimaryColor,
    DisplayOrientation Orientation,
    AudioMode AudioMode,
    int VolumePercent,
    Guid? ActivePlaylistId,
    string? ActivePlaylistName,
    TransitionEffect TransitionEffect,
    bool LoopEnabled,
    string ManifestVersion,
    DateTime GeneratedAtUtc,
    IReadOnlyList<PlaybackItemManifestDto> Items);

public sealed class RegisterDisplayValidator : AbstractValidator<RegisterDisplayRequest>
{
    public RegisterDisplayValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Location).MaximumLength(160);
        RuleFor(x => x.VolumePercent).InclusiveBetween(0, 100);
    }
}

public sealed class UpdateDisplayValidator : AbstractValidator<UpdateDisplayRequest>
{
    public UpdateDisplayValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Location).MaximumLength(160);
        RuleFor(x => x.VolumePercent).InclusiveBetween(0, 100);
    }
}

public sealed class PairDisplayValidator : AbstractValidator<PairDisplayRequest>
{
    public PairDisplayValidator()
    {
        RuleFor(x => x.DeviceCode).NotEmpty().MaximumLength(24);
        RuleFor(x => x.PairingCode).NotEmpty().Length(6, 16);
    }
}

public sealed class DisplayCommandValidator : AbstractValidator<DisplayCommandRequest>
{
    private static readonly string[] Allowed = ["play", "pause", "next", "previous", "mute", "unmute", "set_volume", "reload"];

    public DisplayCommandValidator()
    {
        RuleFor(x => x.Command).NotEmpty()
            .Must(c => Allowed.Contains(c.ToLowerInvariant()))
            .WithMessage($"Command must be one of: {string.Join(", ", Allowed)}.");
        RuleFor(x => x.VolumePercent).InclusiveBetween(0, 100).When(x => x.VolumePercent.HasValue);
    }
}
