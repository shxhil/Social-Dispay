using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Infrastructure.Storage;

/// <summary>
/// Stores media on Supabase Storage's free tier (1 GB free, zero credit card required)
/// so ephemeral container hosts (e.g., Render Free Tier) never lose uploaded ads on restart.
/// </summary>
public sealed class SupabaseStorageService(
    HttpClient httpClient,
    IOptions<StorageOptions> options) : IStorageService
{
    private readonly StorageOptions _options = options.Value;

    public async Task<StoredObjectResult> UploadAsync(Stream content, string storageKey, string contentType, CancellationToken ct)
    {
        EnsureConfigured();
        using var ms = new MemoryStream();
        await content.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"{BaseStorageUrl}/object/{_options.SupabaseBucket}/{EscapePath(storageKey)}");
        AddAuthHeaders(request);
        request.Headers.Add("x-upsert", "true");
        request.Content = new ByteArrayContent(bytes);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(contentType);

        var response = await httpClient.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            throw new ExternalIntegrationException($"Supabase Storage upload failed ({(int)response.StatusCode}): {body}");
        }

        return new StoredObjectResult(storageKey, bytes.LongLength, contentType);
    }

    public async Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct)
    {
        EnsureConfigured();
        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"{BaseStorageUrl}/object/{_options.SupabaseBucket}/{EscapePath(storageKey)}");
        AddAuthHeaders(request);

        var response = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        var ms = new MemoryStream();
        await response.Content.CopyToAsync(ms, ct);
        ms.Position = 0;
        return ms;
    }

    public async Task DeleteAsync(string storageKey, CancellationToken ct)
    {
        EnsureConfigured();
        using var request = new HttpRequestMessage(
            HttpMethod.Delete,
            $"{BaseStorageUrl}/object/{_options.SupabaseBucket}/{EscapePath(storageKey)}");
        AddAuthHeaders(request);

        await httpClient.SendAsync(request, ct);
    }

    public async Task<string> GetAccessibleUrlAsync(Guid mediaItemId, string storageKey, TimeSpan lifetime, CancellationToken ct)
    {
        EnsureConfigured();
        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"{BaseStorageUrl}/object/sign/{_options.SupabaseBucket}/{EscapePath(storageKey)}");
        AddAuthHeaders(request);
        request.Content = JsonContent.Create(new { expiresIn = Math.Max(60, (int)lifetime.TotalSeconds) });

        var response = await httpClient.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            throw new ExternalIntegrationException($"Failed to generate signed URL from Supabase Storage ({(int)response.StatusCode}).");
        }

        var payload = await response.Content.ReadFromJsonAsync<SignResponse>(cancellationToken: ct);
        if (string.IsNullOrWhiteSpace(payload?.SignedUrl))
        {
            throw new ExternalIntegrationException("Supabase Storage returned an empty signed URL.");
        }

        var path = payload.SignedUrl.StartsWith('/') ? payload.SignedUrl : $"/{payload.SignedUrl}";
        return $"{BaseStorageUrl}{path}";
    }

    private string BaseStorageUrl => $"{_options.SupabaseUrl.TrimEnd('/')}/storage/v1";

    private void AddAuthHeaders(HttpRequestMessage request)
    {
        request.Headers.Add("apikey", _options.SupabaseServiceKey);
        if (!_options.SupabaseServiceKey.StartsWith("sb_secret_", StringComparison.OrdinalIgnoreCase))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.SupabaseServiceKey);
        }
    }

    private void EnsureConfigured()
    {
        if (string.IsNullOrWhiteSpace(_options.SupabaseUrl) || string.IsNullOrWhiteSpace(_options.SupabaseServiceKey))
        {
            throw new ExternalIntegrationException("Supabase Storage is selected, but Storage:SupabaseUrl or Storage:SupabaseServiceKey is missing.", 500);
        }
    }

    private static string EscapePath(string key) =>
        string.Join('/', key.Split('/', StringSplitOptions.RemoveEmptyEntries).Select(Uri.EscapeDataString));

    private sealed class SignResponse
    {
        [JsonPropertyName("signedURL")]
        public string? SignedUrl { get; set; }
    }
}
