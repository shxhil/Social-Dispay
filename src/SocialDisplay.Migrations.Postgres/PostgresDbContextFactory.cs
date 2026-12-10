using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Infrastructure.Persistence;

namespace SocialDisplay.Migrations.Postgres;

public sealed class PostgresDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        optionsBuilder.UseNpgsql("Host=localhost;Database=socialdisplay;Username=postgres;Password=postgres",
            b => b.MigrationsAssembly(typeof(PostgresDbContextFactory).Assembly.GetName().Name));

        return new AppDbContext(optionsBuilder.Options, new DesignTimeTenantContext());
    }

    private sealed class DesignTimeTenantContext : ITenantContext
    {
        public Guid? BusinessId => null;
        public Guid? UserId => null;
        public TenantRole? Role => null;
        public Guid? DisplayDeviceId => null;
        public bool IsAuthenticatedUser => false;
        public bool IsDisplayDevice => false;
        public Guid RequireBusinessId() => throw new NotSupportedException();
        public Guid RequireUserId() => throw new NotSupportedException();
        public void EnsureRole(params TenantRole[] allowedRoles) => throw new NotSupportedException();
    }
}
