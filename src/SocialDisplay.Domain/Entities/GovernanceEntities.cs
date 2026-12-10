using SocialDisplay.Domain.Common;
using SocialDisplay.Domain.Enums;

namespace SocialDisplay.Domain.Entities;

public sealed class Subscription : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public string PlanCode { get; set; } = "free-starter";
    public SubscriptionStatus Status { get; set; } = SubscriptionStatus.Active;
    public int MaxDisplays { get; set; } = 5;
    public int MaxStorageMb { get; set; } = 1024;
    public DateTime CurrentPeriodStartUtc { get; set; } = DateTime.UtcNow;
    public DateTime CurrentPeriodEndUtc { get; set; } = DateTime.UtcNow.AddYears(10);
    public bool CancelAtPeriodEnd { get; set; }

    public Business Business { get; set; } = null!;
    public ICollection<Payment> Payments { get; set; } = new List<Payment>();
}

public sealed class Payment : BaseEntity, ITenantEntity
{
    public Guid BusinessId { get; set; }
    public Guid SubscriptionId { get; set; }
    public int AmountCents { get; set; }
    public string Currency { get; set; } = "USD";
    public PaymentStatus Status { get; set; } = PaymentStatus.Succeeded;
    public string? ProviderReference { get; set; }
    public DateTime? PaidAtUtc { get; set; }

    public Subscription Subscription { get; set; } = null!;
}

public sealed class AuditLog
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessId { get; set; }
    public Guid? ActorUserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string? IpAddress { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
