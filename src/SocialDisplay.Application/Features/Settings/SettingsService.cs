using FluentValidation;
using Microsoft.EntityFrameworkCore;
using SocialDisplay.Application.Common.Helpers;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Application.Features.Settings;

public sealed record BusinessSettingsDto(
    Guid Id,
    string Name,
    string Slug,
    string? Industry,
    string? LogoUrl,
    string PrimaryColor,
    string TimeZoneId,
    int DefaultDurationSeconds,
    TransitionEffect DefaultTransition,
    AudioMode DefaultAudioMode,
    int DefaultVolumePercent,
    string PlanCode,
    int MaxDisplays,
    int MaxStorageMb);

public sealed record UpdateBusinessSettingsRequest(
    string Name,
    string? Industry,
    string PrimaryColor,
    string TimeZoneId,
    int DefaultDurationSeconds,
    TransitionEffect DefaultTransition,
    AudioMode DefaultAudioMode,
    int DefaultVolumePercent);

public sealed class UpdateBusinessSettingsValidator : AbstractValidator<UpdateBusinessSettingsRequest>
{
    public UpdateBusinessSettingsValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Industry).MaximumLength(80);
        RuleFor(x => x.PrimaryColor).NotEmpty().Matches("^#[0-9A-Fa-f]{6}$");
        RuleFor(x => x.TimeZoneId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.DefaultDurationSeconds).InclusiveBetween(3, 300);
        RuleFor(x => x.DefaultVolumePercent).InclusiveBetween(0, 100);
    }
}

public sealed class SettingsService(
    IAppDbContext db,
    ITenantContext tenantContext,
    IStorageService storageService)
{
    public async Task<BusinessSettingsDto> GetSettingsAsync(CancellationToken ct)
    {
        var businessId = tenantContext.RequireBusinessId();
        var business = await db.Businesses
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        var subscription = await db.Subscriptions
            .AsNoTracking()
            .Where(s => s.BusinessId == businessId)
            .OrderByDescending(s => s.CreatedAtUtc)
            .FirstOrDefaultAsync(ct);

        string? logoUrl = null;
        if (!string.IsNullOrWhiteSpace(business.LogoStorageKey))
        {
            logoUrl = await storageService.GetAccessibleUrlAsync(business.Id, business.LogoStorageKey, TimeSpan.FromHours(4), ct);
        }

        return new BusinessSettingsDto(
            business.Id,
            business.Name,
            business.Slug,
            business.Industry,
            logoUrl,
            business.PrimaryColor,
            business.TimeZoneId,
            business.DefaultDurationSeconds,
            business.DefaultTransition,
            business.DefaultAudioMode,
            business.DefaultVolumePercent,
            subscription?.PlanCode ?? "free-starter",
            subscription?.MaxDisplays ?? 5,
            subscription?.MaxStorageMb ?? 1024);
    }

    public async Task<BusinessSettingsDto> UpdateSettingsAsync(UpdateBusinessSettingsRequest request, CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        business.Name = request.Name.Trim();
        business.Industry = request.Industry?.Trim();
        business.PrimaryColor = request.PrimaryColor.Trim();
        business.TimeZoneId = request.TimeZoneId.Trim();
        business.DefaultDurationSeconds = request.DefaultDurationSeconds;
        business.DefaultTransition = request.DefaultTransition;
        business.DefaultAudioMode = request.DefaultAudioMode;
        business.DefaultVolumePercent = request.DefaultVolumePercent;

        AuditHelper.AddAudit(db, businessId, userId, "SettingsUpdated", nameof(business), businessId.ToString(),
            "Updated business display defaults and branding");

        await db.SaveChangesAsync(ct);
        return await GetSettingsAsync(ct);
    }

    public async Task<BusinessSettingsDto> UpdateLogoAsync(
        Stream fileStream,
        string originalFileName,
        string contentType,
        long sizeBytes,
        CancellationToken ct)
    {
        tenantContext.EnsureRole(TenantRole.Owner, TenantRole.Admin);
        var businessId = tenantContext.RequireBusinessId();
        var userId = tenantContext.RequireUserId();

        if (sizeBytes <= 0 || sizeBytes > 5 * 1024 * 1024)
        {
            throw new ValidationAppException("Logo size must be between 1 byte and 5 MB.");
        }

        var ext = Path.GetExtension(originalFileName).ToLowerInvariant();
        if (ext is not (".png" or ".jpg" or ".jpeg" or ".webp"))
        {
            throw new ValidationAppException("Logo must be PNG, JPG, or WEBP.");
        }

        var business = await db.Businesses.FirstOrDefaultAsync(b => b.Id == businessId, ct)
            ?? throw new NotFoundException("Business not found.");

        if (!string.IsNullOrWhiteSpace(business.LogoStorageKey))
        {
            await storageService.DeleteAsync(business.LogoStorageKey, ct);
        }

        var key = $"tenants/{businessId}/branding/logo-{Guid.NewGuid():N}{ext}";
        await storageService.UploadAsync(fileStream, key, contentType, ct);

        business.LogoStorageKey = key;
        AuditHelper.AddAudit(db, businessId, userId, "LogoUpdated", nameof(business), businessId.ToString(),
            "Updated business brand logo");

        await db.SaveChangesAsync(ct);
        return await GetSettingsAsync(ct);
    }
}
