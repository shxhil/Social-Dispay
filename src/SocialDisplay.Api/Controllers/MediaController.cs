using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Application.Common.Models;
using SocialDisplay.Application.Features.Media;
using SocialDisplay.Infrastructure.Storage;

namespace SocialDisplay.Api.Controllers;

[ApiController]
[Route("api/media")]
public sealed class MediaController(
    MediaService mediaService,
    IStorageService storageService,
    IOptions<StorageOptions> storageOptions) : ControllerBase
{
    [Authorize(Policy = "UserAccess")]
    [HttpGet]
    public async Task<ActionResult<PagedResult<MediaItemDto>>> GetMedia(
        [FromQuery] MediaQueryParameters query,
        CancellationToken ct) =>
        Ok(await mediaService.GetMediaAsync(query, ct));

    [Authorize(Policy = "UserAccess")]
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<MediaItemDto>> GetById(Guid id, CancellationToken ct) =>
        Ok(await mediaService.GetByIdAsync(id, ct));

    [Authorize(Policy = "UserAccess")]
    [HttpPost("upload")]
    [RequestSizeLimit(105 * 1024 * 1024)]
    public async Task<ActionResult<MediaItemDto>> Upload(
        IFormFile file,
        [FromForm] string? title,
        [FromForm] int? durationSeconds,
        CancellationToken ct)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(new ProblemDetails { Title = "validation_error", Detail = "No file was uploaded.", Status = 400 });
        }

        await using var stream = file.OpenReadStream();
        var item = await mediaService.UploadAsync(stream, file.FileName, file.ContentType, file.Length, title, durationSeconds, ct);
        return CreatedAtAction(nameof(GetById), new { id = item.Id }, item);
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPost("from-url")]
    public async Task<ActionResult<MediaItemDto>> ImportFromUrl([FromBody] ImportMediaFromUrlRequest request, CancellationToken ct)
    {
        var item = await mediaService.ImportFromUrlAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = item.Id }, item);
    }

    [Authorize(Policy = "UserAccess")]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<MediaItemDto>> Update(Guid id, [FromBody] UpdateMediaItemRequest request, CancellationToken ct) =>
        Ok(await mediaService.UpdateAsync(id, request, ct));

    [Authorize(Policy = "UserAccess")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediaService.DeleteAsync(id, ct);
        return NoContent();
    }

    [AllowAnonymous]
    [HttpGet("stream")]
    public async Task<IActionResult> Stream(
        [FromQuery] string key,
        [FromQuery] long exp,
        [FromQuery] string sig,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(key) ||
            !SignedStreamUrlHelper.Verify(key, exp, sig, storageOptions.Value.SigningSecret))
        {
            return Unauthorized();
        }

        var stream = await storageService.OpenReadAsync(key, ct);
        if (stream is null)
        {
            return NotFound();
        }

        var contentType = Path.GetExtension(key).ToLowerInvariant() switch
        {
            ".mp4" => "video/mp4",
            ".webm" => "video/webm",
            ".png" => "image/png",
            ".webp" => "image/webp",
            ".jpg" or ".jpeg" => "image/jpeg",
            _ => "application/octet-stream"
        };

        return File(stream, contentType, enableRangeProcessing: true);
    }
}
