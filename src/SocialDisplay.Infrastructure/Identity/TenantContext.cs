using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Infrastructure.Identity;

public sealed class TenantContext(IHttpContextAccessor httpContextAccessor) : ITenantContext
{
    private ClaimsPrincipal? Principal => httpContextAccessor.HttpContext?.User;

    public Guid? BusinessId
    {
        get
        {
            var raw = Principal?.FindFirst("business_id")?.Value;
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public Guid? UserId
    {
        get
        {
            if (IsDisplayDevice) return null;
            var raw = Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value
                      ?? Principal?.FindFirst("sub")?.Value;
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public TenantRole? Role
    {
        get
        {
            var raw = Principal?.FindFirst("tenant_role")?.Value
                      ?? Principal?.FindFirst(ClaimTypes.Role)?.Value;
            return Enum.TryParse<TenantRole>(raw, out var role) ? role : null;
        }
    }

    public Guid? DisplayDeviceId
    {
        get
        {
            var raw = Principal?.FindFirst("device_id")?.Value;
            return Guid.TryParse(raw, out var id) ? id : null;
        }
    }

    public bool IsDisplayDevice =>
        string.Equals(Principal?.FindFirst("scope")?.Value, "display:playback", StringComparison.Ordinal);

    public bool IsAuthenticatedUser =>
        (Principal?.Identity?.IsAuthenticated ?? false) && !IsDisplayDevice && UserId.HasValue;

    public Guid RequireBusinessId()
        => BusinessId ?? throw new ForbiddenException("Active business context is required.");

    public Guid RequireUserId()
        => UserId ?? throw new UnauthorizedAppException("Authenticated user context is required.");

    public void EnsureRole(params TenantRole[] allowedRoles)
    {
        if (!IsAuthenticatedUser)
        {
            throw new UnauthorizedAppException("Authenticated user context is required.");
        }

        if (!Role.HasValue || !allowedRoles.Contains(Role.Value))
        {
            throw new ForbiddenException("Your role does not permit this operation.");
        }
    }
}
