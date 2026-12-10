using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using SocialDisplay.Application.Features.Displays;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Route("api/displays")]
public sealed class DisplaysController(DisplayService displayService) : ControllerBase
{
    [Authorize(Policy = "UserAccess")]
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<DisplayDeviceDto>>> GetDisplays(CancellationToken ct) =>
        Ok(await displayService.GetDisplaysAsync(ct));

    [Authorize(Policy = "UserAccess")]
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<DisplayDeviceDto>> GetById(Guid id, CancellationToken ct) =>
        Ok(await displayService.GetByIdAsync(id, ct));

    [Authorize(Policy = "UserAccess")]
    [HttpPost]
    public async Task<ActionResult<RegisterDisplayResponse>> Register([FromBody] RegisterDisplayRequest request, CancellationToken ct)
    {
        var result = await displayService.RegisterAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Display.Id }, result);
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPost("{id:guid}/regenerate-pairing-code")]
    public async Task<ActionResult<RegisterDisplayResponse>> RegeneratePairingCode(Guid id, CancellationToken ct) =>
        Ok(await displayService.RegeneratePairingCodeAsync(id, ct));

    [AllowAnonymous]
    [EnableRateLimiting("pairing")]
    [HttpPost("pair")]
    public async Task<ActionResult<PairDisplayResponse>> Pair([FromBody] PairDisplayRequest request, CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var ua = Request.Headers.UserAgent.ToString();
        return Ok(await displayService.PairAsync(request, ip, ua, ct));
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<DisplayDeviceDto>> Update(Guid id, [FromBody] UpdateDisplayRequest request, CancellationToken ct) =>
        Ok(await displayService.UpdateAsync(id, request, ct));

    [Authorize(Policy = "UserAccess")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await displayService.DeleteAsync(id, ct);
        return NoContent();
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPost("{id:guid}/commands")]
    public async Task<IActionResult> SendCommand(Guid id, [FromBody] DisplayCommandRequest request, CancellationToken ct)
    {
        await displayService.SendCommandAsync(id, request, ct);
        return Accepted();
    }

    [Authorize(Policy = "DisplayOrUserAccess")]
    [HttpGet("{deviceCode}/manifest")]
    public async Task<ActionResult<PlaybackManifestDto>> GetManifest(string deviceCode, CancellationToken ct) =>
        Ok(await displayService.GetManifestAsync(deviceCode, ct));

    [Authorize(Policy = "DisplayOrUserAccess")]
    [HttpPost("{deviceCode}/telemetry")]
    public async Task<IActionResult> RecordTelemetry(string deviceCode, [FromBody] DisplayTelemetryRequest request, CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var ua = Request.Headers.UserAgent.ToString();
        await displayService.RecordTelemetryAsync(deviceCode, request, ip, ua, ct);
        return NoContent();
    }
}
