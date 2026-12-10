using Microsoft.Extensions.Options;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Infrastructure.Storage;

public sealed class LocalFileStorageService(IOptions<StorageOptions> options) : IStorageService
{
    private readonly StorageOptions _options = options.Value;

    public async Task<StoredObjectResult> UploadAsync(Stream content, string storageKey, string contentType, CancellationToken ct)
    {
        var fullPath = ResolveSafePath(storageKey);
        Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);

        await using var fileStream = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);
        await content.CopyToAsync(fileStream, ct);

        return new StoredObjectResult(storageKey, fileStream.Length, contentType);
    }

    public Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct)
    {
        var fullPath = ResolveSafePath(storageKey);
        if (!File.Exists(fullPath))
        {
            return Task.FromResult<Stream?>(null);
        }

        Stream stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return Task.FromResult<Stream?>(stream);
    }

    public Task DeleteAsync(string storageKey, CancellationToken ct)
    {
        var fullPath = ResolveSafePath(storageKey);
        if (File.Exists(fullPath))
        {
            File.Delete(fullPath);
        }

        return Task.CompletedTask;
    }

    public Task<string> GetAccessibleUrlAsync(Guid mediaItemId, string storageKey, TimeSpan lifetime, CancellationToken ct)
    {
        var exp = DateTimeOffset.UtcNow.Add(lifetime).ToUnixTimeSeconds();
        var sig = SignedStreamUrlHelper.Sign(storageKey, exp, _options.SigningSecret);
        var encodedKey = Uri.EscapeDataString(storageKey);
        var baseUrl = _options.PublicApiBaseUrl.TrimEnd('/');
        return Task.FromResult($"{baseUrl}/api/media/stream?key={encodedKey}&exp={exp}&sig={sig}");
    }

    public string ResolveSafePath(string storageKey)
    {
        var root = Path.GetFullPath(_options.LocalRootPath);
        var candidate = Path.GetFullPath(Path.Combine(root, storageKey.Replace('/', Path.DirectorySeparatorChar)));
        if (!candidate.StartsWith(root, StringComparison.OrdinalIgnoreCase))
        {
            throw new ValidationAppException("Invalid storage key path.");
        }

        return candidate;
    }
}
