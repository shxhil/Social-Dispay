using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using SocialDisplay.Application.Features.Auth;
using SocialDisplay.Application.Features.Dashboard;
using SocialDisplay.Application.Features.Displays;
using SocialDisplay.Application.Features.Media;
using SocialDisplay.Application.Features.Playlists;
using SocialDisplay.Application.Features.Settings;
using SocialDisplay.Application.Features.SocialAccounts;

namespace SocialDisplay.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);

        services.AddScoped<AuthService>();
        services.AddScoped<DashboardService>();
        services.AddScoped<MediaService>();
        services.AddScoped<PlaylistService>();
        services.AddScoped<DisplayService>();
        services.AddScoped<SocialAccountService>();
        services.AddScoped<SettingsService>();

        return services;
    }
}
