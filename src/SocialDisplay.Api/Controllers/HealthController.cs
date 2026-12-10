using Microsoft.AspNetCore.Mvc;

namespace SocialDisplay.Api.Controllers;

[ApiController]
public sealed class HealthController : ControllerBase
{
    [HttpGet("/healthz")]
    [HttpGet("/api/health")]
    public IActionResult Get() => Ok(new { status = "ok", timestampUtc = DateTime.UtcNow });
}
