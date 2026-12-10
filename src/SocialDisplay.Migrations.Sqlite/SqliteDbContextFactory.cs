using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Domain.Enums;
using SocialDisplay.Infrastructure.Persistence;

namespace SocialDisplay.Migrations.Sqlite;

public sealed class SqliteDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        optionsBuilder.UseSqlite("Data Source=design_socialdisplay.db",
            b => b.MigrationsAssembly(typeof(SqliteDbContextFactory).Assembly.GetName().Name));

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
