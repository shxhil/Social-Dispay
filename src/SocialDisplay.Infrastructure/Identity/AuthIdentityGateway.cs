using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Infrastructure.Identity;

public sealed class AuthIdentityGateway(
    UserManager<ApplicationUser> userManager,
    IOptions<JwtOptions> jwtOptions) : IAuthIdentityGateway
{
    private readonly JwtOptions _jwt = jwtOptions.Value;

    public async Task<AuthUserResult> CreateUserAsync(string email, string password, string fullName, CancellationToken ct)
    {
        var existing = await userManager.FindByEmailAsync(email);
        if (existing is not null)
        {
            throw new ConflictException("An account with this email already exists.");
        }

        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            Email = email,
            UserName = email,
            FullName = fullName,
            EmailConfirmed = true,
            IsActive = true,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };

        var result = await userManager.CreateAsync(user, password);
        if (!result.Succeeded)
        {
            var errors = result.Errors
                .GroupBy(e => e.Code)
                .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray());
            throw new ValidationAppException("Account creation failed.", errors);
        }

        return new AuthUserResult(user.Id, user.Email!, user.FullName, user.AvatarUrl);
    }

    public async Task<AuthUserResult?> ValidateCredentialsAsync(string email, string password, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(email);
        if (user is null || !user.IsActive)
        {
            return null;
        }

        var valid = await userManager.CheckPasswordAsync(user, password);
        return valid ? new AuthUserResult(user.Id, user.Email!, user.FullName, user.AvatarUrl) : null;
    }

    public async Task<AuthUserResult?> FindUserByIdAsync(Guid userId, CancellationToken ct)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || !user.IsActive)
        {
            return null;
        }

        return new AuthUserResult(user.Id, user.Email!, user.FullName, user.AvatarUrl);
    }

    public async Task<string?> GeneratePasswordResetTokenAsync(string email, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(email);
        if (user is null || !user.IsActive)
        {
            return null;
        }

        return await userManager.GeneratePasswordResetTokenAsync(user);
    }

    public async Task ResetPasswordAsync(string email, string token, string newPassword, CancellationToken ct)
    {
        var user = await userManager.FindByEmailAsync(email)
            ?? throw new ValidationAppException("Invalid password reset request.");

        var result = await userManager.ResetPasswordAsync(user, token, newPassword);
        if (!result.Succeeded)
        {
            var errors = result.Errors
                .GroupBy(e => e.Code)
                .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray());
            throw new ValidationAppException("Password reset failed.", errors);
        }
    }

    public async Task UpdateUserProfileAsync(Guid userId, string fullName, CancellationToken ct)
    {
        var user = await userManager.FindByIdAsync(userId.ToString())
            ?? throw new NotFoundException("User not found.");

        user.FullName = fullName;
        user.UpdatedAtUtc = DateTime.UtcNow;
        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
        {
            throw new ValidationAppException("Failed to update user profile.");
        }
    }

    public string CreateAccessToken(AuthUserResult user, Guid businessId, TenantRole role)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new("full_name", user.FullName),
            new("business_id", businessId.ToString()),
            new("tenant_role", role.ToString()),
            new(ClaimTypes.Role, role.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
        };

        return SignJwt(claims, DateTime.UtcNow.AddMinutes(_jwt.AccessTokenMinutes));
    }

    public string CreateDeviceToken(DisplayDevice device)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, device.Id.ToString()),
            new("device_id", device.Id.ToString()),
            new("device_code", device.DeviceCode),
            new("business_id", device.BusinessId.ToString()),
            new("scope", "display:playback"),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N"))
        };

        return SignJwt(claims, DateTime.UtcNow.AddDays(_jwt.DeviceTokenDays));
    }

    public (string RawToken, string TokenHash) CreateOpaqueToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(48);
        var raw = Convert.ToBase64String(bytes)
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
        return (raw, HashToken(raw));
    }

    public string HashToken(string rawToken) => DomainHelpers.Sha256Hex(rawToken);

    private string SignJwt(IEnumerable<Claim> claims, DateTime expiresAtUtc)
    {
        var keyBytes = Encoding.UTF8.GetBytes(_jwt.SecretKey);
        var creds = new SigningCredentials(new SymmetricSecurityKey(keyBytes), SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAtUtc,
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public sealed class AesGcmTokenProtector(Microsoft.Extensions.Configuration.IConfiguration configuration) : ITokenProtector
{
    private readonly byte[] _key = DeriveKey(configuration);

    public string Protect(string plaintext)
    {
        var nonce = RandomNumberGenerator.GetBytes(AesGcm.NonceByteSizes.MaxSize);
        var plainBytes = Encoding.UTF8.GetBytes(plaintext);
        var cipherBytes = new byte[plainBytes.Length];
        var tag = new byte[AesGcm.TagByteSizes.MaxSize];

        using var aes = new AesGcm(_key, AesGcm.TagByteSizes.MaxSize);
        aes.Encrypt(nonce, plainBytes, cipherBytes, tag);

        var combined = new byte[nonce.Length + tag.Length + cipherBytes.Length];
        Buffer.BlockCopy(nonce, 0, combined, 0, nonce.Length);
        Buffer.BlockCopy(tag, 0, combined, nonce.Length, tag.Length);
        Buffer.BlockCopy(cipherBytes, 0, combined, nonce.Length + tag.Length, cipherBytes.Length);
        return Convert.ToBase64String(combined);
    }

    public string Unprotect(string ciphertext)
    {
        var combined = Convert.FromBase64String(ciphertext);
        var nonceLen = AesGcm.NonceByteSizes.MaxSize;
        var tagLen = AesGcm.TagByteSizes.MaxSize;
        if (combined.Length < nonceLen + tagLen)
        {
            throw new CryptographicException("Invalid encrypted payload.");
        }

        var nonce = combined.AsSpan(0, nonceLen);
        var tag = combined.AsSpan(nonceLen, tagLen);
        var cipher = combined.AsSpan(nonceLen + tagLen);
        var plain = new byte[cipher.Length];

        using var aes = new AesGcm(_key, tagLen);
        aes.Decrypt(nonce, cipher, tag, plain);
        return Encoding.UTF8.GetString(plain);
    }

    private static byte[] DeriveKey(Microsoft.Extensions.Configuration.IConfiguration configuration)
    {
        var raw = configuration["Security:TokenEncryptionKey"]
                  ?? configuration["Jwt:SecretKey"]
                  ?? throw new InvalidOperationException("Token encryption key is missing.");
        return SHA256.HashData(Encoding.UTF8.GetBytes($"SocialDisplay.TokenKey:{raw}"));
    }
}
