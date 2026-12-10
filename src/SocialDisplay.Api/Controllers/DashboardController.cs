using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SocialDisplay.Application.Features.Dashboard;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Authorize(Policy = "UserAccess")]
[Route("api/dashboard")]
public sealed class DashboardController(DashboardService dashboardService) : ControllerBase
{
    [HttpGet("overview")]
    public async Task<ActionResult<DashboardOverviewDto>> GetOverview(CancellationToken ct) =>
        Ok(await dashboardService.GetOverviewAsync(ct));
}
