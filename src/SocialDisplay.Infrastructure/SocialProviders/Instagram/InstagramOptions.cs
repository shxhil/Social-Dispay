namespace SocialDisplay.Infrastructure.SocialProviders.Instagram;

public sealed class InstagramOptions
{
    public const string SectionName = "Instagram";
    public string AppId { get; set; } = string.Empty;
    public string AppSecret { get; set; } = string.Empty;
    public string RedirectUri { get; set; } = "http://localhost:5173/app/social/callback";
    public string? AppAccessToken { get; set; }
    public bool EnableOEmbed { get; set; }
}
