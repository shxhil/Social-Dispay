using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using SocialDisplay.Application.Features.Auth;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(AuthService authService) : ControllerBase
{
    private const string RefreshCookieName = "sd_refresh_token";

    [HttpPost("register")]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Register([FromBody] RegisterRequest request, CancellationToken ct)
    {
        var result = await authService.RegisterAsync(request, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("login")]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var result = await authService.LoginAsync(request, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("refresh")]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthResponse>> Refresh([FromBody] RefreshTokenRequest? body, CancellationToken ct)
    {
        var rawToken = !string.IsNullOrWhiteSpace(body?.RefreshToken)
            ? body.RefreshToken
            : Request.Cookies[RefreshCookieName] ?? string.Empty;
        var result = await authService.RefreshAsync(rawToken, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout([FromBody] RefreshTokenRequest? body, CancellationToken ct)
    {
        var rawToken = !string.IsNullOrWhiteSpace(body?.RefreshToken)
            ? body.RefreshToken
            : Request.Cookies[RefreshCookieName];
        await authService.LogoutAsync(rawToken, ct);
        Response.Cookies.Delete(RefreshCookieName, BuildCookieOptions());
        return NoContent();
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPost("switch-business")]
    public async Task<ActionResult<AuthResponse>> SwitchBusiness([FromBody] SwitchBusinessRequest request, CancellationToken ct)
    {
        var result = await authService.SwitchBusinessAsync(request.BusinessId, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [Authorize(Policy = "UserAccess")]
    [HttpGet("profile")]
    public async Task<ActionResult<UserProfileDto>> GetProfile(CancellationToken ct) =>
        Ok(await authService.GetProfileAsync(ct));

    [Authorize(Policy = "UserAccess")]
    [HttpPut("profile")]
    public async Task<ActionResult<UserProfileDto>> UpdateProfile([FromBody] UpdateProfileRequest request, CancellationToken ct) =>
        Ok(await authService.UpdateProfileAsync(request, ct));

    [HttpPost("forgot-password")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request, CancellationToken ct)
    {
        var token = await authService.ForgotPasswordAsync(request, ct);
        // Never leak whether email exists; in Development return token preview for testing only.
        return Ok(new
        {
            message = "If an account exists for that email, reset instructions have been generated.",
            devResetToken = HttpContext.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment() ? token : null
        });
    }

    [HttpPost("reset-password")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request, CancellationToken ct)
    {
        await authService.ResetPasswordAsync(request, ct);
        return Ok(new { message = "Password updated successfully." });
    }

    private void SetRefreshCookie(string? refreshToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return;
        Response.Cookies.Append(RefreshCookieName, refreshToken, BuildCookieOptions(DateTimeOffset.UtcNow.AddDays(14)));
    }

    private CookieOptions BuildCookieOptions(DateTimeOffset? expires = null)
    {
        var isHttps = Request.IsHttps;
        return new CookieOptions
        {
            HttpOnly = true,
            Secure = isHttps,
            SameSite = isHttps ? SameSiteMode.None : SameSiteMode.Lax,
            Expires = expires,
            Path = "/api/auth"
        };
    }
}
