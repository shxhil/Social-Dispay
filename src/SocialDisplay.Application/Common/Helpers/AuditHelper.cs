using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Entities;

namespace SocialDisplay.Application.Common.Helpers;

public static class AuditHelper
{
    public static void AddAudit(
        IAppDbContext db,
        Guid businessId,
        Guid? actorUserId,
        string action,
        string entityType,
        string? entityId,
        string summary,
        string? ipAddress = null)
    {
        db.AuditLogs.Add(new AuditLog
        {
            BusinessId = businessId,
            ActorUserId = actorUserId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Summary = summary,
            IpAddress = ipAddress,
            CreatedAtUtc = DateTime.UtcNow
        });
    }
}
