using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SocialDisplay.Application.Features.SocialAccounts;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Authorize(Policy = "UserAccess")]
[Route("api/social-accounts")]
public sealed class SocialAccountsController(SocialAccountService socialAccountService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<SocialAccountDto>>> GetAccounts(CancellationToken ct) =>
        Ok(await socialAccountService.GetAccountsAsync(ct));

    [HttpGet("instagram/connect-url")]
    public ActionResult<SocialConnectUrlDto> GetInstagramConnectUrl() =>
        Ok(socialAccountService.GetInstagramConnectUrl());

    [HttpPost("instagram/callback")]
    public async Task<ActionResult<SocialAccountDto>> CompleteInstagramCallback(
        [FromBody] InstagramOAuthCallbackRequest request,
        CancellationToken ct) =>
        Ok(await socialAccountService.CompleteInstagramCallbackAsync(request, ct));

    [HttpPost("{id:guid}/sync")]
    public async Task<ActionResult<SocialSyncResultDto>> Sync(Guid id, CancellationToken ct) =>
        Ok(await socialAccountService.SyncAccountMediaAsync(id, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Disconnect(Guid id, CancellationToken ct)
    {
        await socialAccountService.DisconnectAsync(id, ct);
        return NoContent();
    }
}
