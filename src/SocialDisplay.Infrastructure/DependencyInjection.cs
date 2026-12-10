using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using SocialDisplay.Application.Common.Interfaces;
using SocialDisplay.Infrastructure.BackgroundJobs;
using SocialDisplay.Infrastructure.Identity;
using SocialDisplay.Infrastructure.Persistence;
using SocialDisplay.Infrastructure.Persistence.Interceptors;
using SocialDisplay.Infrastructure.SocialProviders.Instagram;
using SocialDisplay.Infrastructure.Storage;

namespace SocialDisplay.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddHttpContextAccessor();
        services.AddDataProtection();
        services.AddSingleton<AuditSaveChangesInterceptor>();

        services.Configure<JwtOptions>(configuration.GetSection(JwtOptions.SectionName));
        services.Configure<StorageOptions>(configuration.GetSection(StorageOptions.SectionName));
        services.Configure<InstagramOptions>(configuration.GetSection(InstagramOptions.SectionName));

        services.AddScoped<ITenantContext, TenantContext>();
        services.AddSingleton<ITokenProtector, AesGcmTokenProtector>();
        services.AddScoped<IAuthIdentityGateway, AuthIdentityGateway>();

        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            var cfg = sp.GetRequiredService<IConfiguration>();
            var dbProvider = cfg["DatabaseProvider"] ?? "Sqlite";
            var connectionString = cfg.GetConnectionString("DefaultConnection")
                ?? "Data Source=socialdisplay.db";

            var interceptor = sp.GetRequiredService<AuditSaveChangesInterceptor>();
            options.AddInterceptors(interceptor);

            if (string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase))
            {
                options.UseNpgsql(connectionString, npgsql =>
                {
                    npgsql.MigrationsAssembly("SocialDisplay.Migrations.Postgres");
                    npgsql.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
                    npgsql.EnableRetryOnFailure(3);
                });
            }
            else
            {
                options.UseSqlite(connectionString, sqlite =>
                {
                    sqlite.MigrationsAssembly("SocialDisplay.Migrations.Sqlite");
                    sqlite.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery);
                });
            }
        });

        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());

        services.AddIdentityCore<ApplicationUser>(options =>
            {
                options.Password.RequireDigit = true;
                options.Password.RequireLowercase = true;
                options.Password.RequireUppercase = true;
                options.Password.RequireNonAlphanumeric = false;
                options.Password.RequiredLength = 8;
                options.User.RequireUniqueEmail = true;
            })
            .AddEntityFrameworkStores<AppDbContext>()
            .AddDefaultTokenProviders();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer();

        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<Microsoft.Extensions.Options.IOptions<JwtOptions>>((options, jwtAccessor) =>
            {
                var jwt = jwtAccessor.Value;
                if (string.IsNullOrWhiteSpace(jwt.SecretKey) || jwt.SecretKey.Length < 32)
                {
                    throw new InvalidOperationException("Jwt:SecretKey must be configured and at least 32 characters long.");
                }

                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwt.Issuer,
                    ValidateAudience = true,
                    ValidAudience = jwt.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SecretKey)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromSeconds(30)
                };

                // Allow SignalR WebSocket authentication via query string ?access_token=...
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        var accessToken = context.Request.Query["access_token"];
                        var path = context.HttpContext.Request.Path;
                        if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs/display"))
                        {
                            context.Token = accessToken;
                        }
                        return Task.CompletedTask;
                    }
                };
            });

        services.AddAuthorization(options =>
        {
            options.AddPolicy("UserAccess", policy =>
                policy.RequireAuthenticatedUser()
                    .RequireAssertion(ctx => !ctx.User.HasClaim("scope", "display:playback")));

            options.AddPolicy("DisplayOrUserAccess", policy =>
                policy.RequireAuthenticatedUser());
        });

        services.AddSingleton<LocalFileStorageService>();
        services.AddHttpClient<SupabaseStorageService>();
        services.AddScoped<IStorageService>(sp =>
        {
            var opts = sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<StorageOptions>>().Value;
            return string.Equals(opts.Provider, "Supabase", StringComparison.OrdinalIgnoreCase)
                ? sp.GetRequiredService<SupabaseStorageService>()
                : sp.GetRequiredService<LocalFileStorageService>();
        });

        services.AddHttpClient<ISocialMediaProvider, InstagramMediaProvider>();

        services.AddHostedService<DisplayOfflineMonitorWorker>();
        services.AddHostedService<SocialMediaSyncWorker>();

        return services;
    }
}
