using System.Security.Cryptography;
using System.Text;

namespace SocialDisplay.Infrastructure.Storage;

public sealed class StorageOptions
{
    public const string SectionName = "Storage";
    /// <summary>"Local" for development, "Supabase" for free cloud production.</summary>
    public string Provider { get; set; } = "Local";
    public string LocalRootPath { get; set; } = "storage";
    public string SigningSecret { get; set; } = string.Empty;
    public string PublicApiBaseUrl { get; set; } = "http://localhost:5080";
    public string SupabaseUrl { get; set; } = string.Empty;
    public string SupabaseServiceKey { get; set; } = string.Empty;
    public string SupabaseBucket { get; set; } = "social-display-media";
}

public static class SignedStreamUrlHelper
{
    public static string Sign(string storageKey, long expiresUnixSeconds, string secret)
    {
        var payload = $"{storageKey}|{expiresUnixSeconds}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
        var hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(payload));
        return Convert.ToHexStringLower(hash);
    }

    public static bool Verify(string storageKey, long expiresUnixSeconds, string signature, string secret)
    {
        if (DateTimeOffset.UtcNow.ToUnixTimeSeconds() > expiresUnixSeconds)
        {
            return false;
        }

        var expected = Sign(storageKey, expiresUnixSeconds, secret);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expected),
            Encoding.UTF8.GetBytes(signature ?? string.Empty));
    }
}
