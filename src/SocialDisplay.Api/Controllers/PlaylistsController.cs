using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SocialDisplay.Application.Features.Playlists;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Authorize(Policy = "UserAccess")]
[Route("api/playlists")]
public sealed class PlaylistsController(PlaylistService playlistService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<PlaylistSummaryDto>>> GetPlaylists(CancellationToken ct) =>
        Ok(await playlistService.GetPlaylistsAsync(ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<PlaylistDetailDto>> GetById(Guid id, CancellationToken ct) =>
        Ok(await playlistService.GetByIdAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<PlaylistDetailDto>> Create([FromBody] CreatePlaylistRequest request, CancellationToken ct)
    {
        var created = await playlistService.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<PlaylistDetailDto>> Update(Guid id, [FromBody] UpdatePlaylistRequest request, CancellationToken ct) =>
        Ok(await playlistService.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await playlistService.DeleteAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/items")]
    public async Task<ActionResult<PlaylistDetailDto>> AddItem(Guid id, [FromBody] AddPlaylistItemRequest request, CancellationToken ct) =>
        Ok(await playlistService.AddItemAsync(id, request, ct));

    [HttpPut("{id:guid}/items/reorder")]
    public async Task<ActionResult<PlaylistDetailDto>> ReorderItems(Guid id, [FromBody] ReorderPlaylistItemsRequest request, CancellationToken ct) =>
        Ok(await playlistService.ReorderItemsAsync(id, request, ct));

    [HttpDelete("{id:guid}/items/{itemId:guid}")]
    public async Task<ActionResult<PlaylistDetailDto>> RemoveItem(Guid id, Guid itemId, CancellationToken ct) =>
        Ok(await playlistService.RemoveItemAsync(id, itemId, ct));
}
