using FluentValidation;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.SocialAccounts;

public sealed record SocialAccountDto(
    Guid Id,
    SocialPlatform Platform,
    string ExternalAccountId,
    string Username,
    string AccountType,
    SocialAccountStatus Status,
    DateTime? TokenExpiresAtUtc,
    DateTime? LastSyncedAtUtc,
    DateTime CreatedAtUtc);

public sealed record SocialConnectUrlDto(
    bool IsProviderConfigured,
    string? AuthorizationUrl,
    string Instructions);

public sealed record InstagramOAuthCallbackRequest(string Code, string State);

public sealed record SocialSyncResultDto(
    Guid SocialAccountId,
    int ImportedCount,
    int UpdatedCount,
    int UnavailableMediaCount,
    string Message);

public sealed class InstagramOAuthCallbackValidator : AbstractValidator<InstagramOAuthCallbackRequest>
{
    public InstagramOAuthCallbackValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.State).NotEmpty();
    }
}
