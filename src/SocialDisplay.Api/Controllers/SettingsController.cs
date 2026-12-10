using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SocialDisplay.Application.Features.Settings;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Authorize(Policy = "UserAccess")]
[Route("api/settings")]
public sealed class SettingsController(SettingsService settingsService) : ControllerBase
{
    [HttpGet("business")]
    public async Task<ActionResult<BusinessSettingsDto>> GetBusinessSettings(CancellationToken ct) =>
        Ok(await settingsService.GetSettingsAsync(ct));

    [HttpPut("business")]
    public async Task<ActionResult<BusinessSettingsDto>> UpdateBusinessSettings(
        [FromBody] UpdateBusinessSettingsRequest request,
        CancellationToken ct) =>
        Ok(await settingsService.UpdateSettingsAsync(request, ct));

    [HttpPost("business/logo")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<ActionResult<BusinessSettingsDto>> UploadLogo(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new ProblemDetails { Title = "validation_error", Detail = "No logo file uploaded.", Status = 400 });
        }

        await using var stream = file.OpenReadStream();
        return Ok(await settingsService.UpdateLogoAsync(stream, file.FileName, file.ContentType, file.Length, ct));
    }
}
