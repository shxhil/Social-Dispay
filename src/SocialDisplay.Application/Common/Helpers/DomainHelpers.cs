using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace SocialDisplay.Application.Common.Helpers;

public static partial class DomainHelpers
{
    public static string GenerateSlug(string input)
    {
        var decomposed = input.Trim().Normalize(NormalizationForm.FormD);
        var asciiBuilder = new StringBuilder(decomposed.Length);
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            {
                asciiBuilder.Append(c);
            }
        }

        var lower = asciiBuilder.ToString().Normalize(NormalizationForm.FormC).ToLowerInvariant();
        var clean = SlugRegex().Replace(lower, "-").Trim('-');
        return string.IsNullOrWhiteSpace(clean) ? $"business-{RandomSuffix(6).ToLowerInvariant()}" : clean;
    }

    public static string GenerateCode(int length)
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        var bytes = RandomNumberGenerator.GetBytes(length);
        var chars = new char[length];
        for (var i = 0; i < length; i++)
        {
            chars[i] = alphabet[bytes[i] % alphabet.Length];
        }

        return new string(chars);
    }

    private static string RandomSuffix(int length) => GenerateCode(length);

    public static string Sha256Hex(string value)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return Convert.ToHexStringLower(hash);
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex SlugRegex();
}
