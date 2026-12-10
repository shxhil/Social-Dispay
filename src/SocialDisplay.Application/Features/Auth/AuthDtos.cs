using FluentValidation;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Application.Features.Auth;

public sealed record RegisterRequest(
    string FullName,
    string Email,
    string Password,
    string BusinessName,
    string? Industry,
    string? TimeZoneId);

public sealed record LoginRequest(
    string Email,
    string Password,
    Guid? BusinessId);

public sealed record RefreshTokenRequest(string? RefreshToken);

public sealed record SwitchBusinessRequest(Guid BusinessId);

public sealed record ForgotPasswordRequest(string Email);

public sealed record ResetPasswordRequest(string Email, string Token, string NewPassword);

public sealed record UpdateProfileRequest(string FullName);

public sealed record UserBusinessSummaryDto(
    Guid BusinessId,
    string Name,
    string Slug,
    TenantRole Role);

public sealed record AuthResponse(
    string AccessToken,
    DateTime ExpiresAtUtc,
    string? RefreshToken,
    Guid UserId,
    string Email,
    string FullName,
    Guid ActiveBusinessId,
    TenantRole ActiveRole,
    IReadOnlyList<UserBusinessSummaryDto> Businesses);

public sealed record UserProfileDto(
    Guid UserId,
    string Email,
    string FullName,
    Guid ActiveBusinessId,
    TenantRole ActiveRole,
    IReadOnlyList<UserBusinessSummaryDto> Businesses);

public sealed class RegisterRequestValidator : AbstractValidator<RegisterRequest>
{
    public RegisterRequestValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(200);
        RuleFor(x => x.Password).NotEmpty().MinimumLength(8).MaximumLength(100);
        RuleFor(x => x.BusinessName).NotEmpty().MinimumLength(2).MaximumLength(120);
        RuleFor(x => x.Industry).MaximumLength(80);
    }
}

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Password).NotEmpty();
    }
}

public sealed class ResetPasswordRequestValidator : AbstractValidator<ResetPasswordRequest>
{
    public ResetPasswordRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Token).NotEmpty();
        RuleFor(x => x.NewPassword).NotEmpty().MinimumLength(8).MaximumLength(100);
    }
}

public sealed class UpdateProfileRequestValidator : AbstractValidator<UpdateProfileRequest>
{
    public UpdateProfileRequestValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
    }
}
