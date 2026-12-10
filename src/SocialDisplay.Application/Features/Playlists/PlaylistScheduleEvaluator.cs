using SocialDisplay.Domain.Entities;

namespace SocialDisplay.Application.Features.Playlists;

public static class PlaylistScheduleEvaluator
{
    public static DisplayPlaylist? SelectActiveAssignment(
        IEnumerable<DisplayPlaylist> assignments,
        string businessTimeZoneId,
        DateTime utcNow)
    {
        var tz = ResolveTimeZone(businessTimeZoneId);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc), tz);

        var eligible = assignments
            .Where(a => a.Playlist is not null && !a.Playlist.IsDeleted && a.Playlist.IsActive)
            .Where(a => IsAssignmentWindowActive(a, utcNow))
            .Where(a => IsPlaylistScheduleActive(a.Playlist, utcNow, localNow))
            .OrderByDescending(a => a.Priority)
            .ThenBy(a => a.IsDefault) // scheduled overrides (IsDefault=false) win ties over fallback defaults
            .ThenBy(a => a.CreatedAtUtc)
            .ToList();

        return eligible.FirstOrDefault();
    }

    public static bool IsAssignmentWindowActive(DisplayPlaylist assignment, DateTime utcNow)
    {
        if (assignment.StartsAtUtc.HasValue && utcNow < assignment.StartsAtUtc.Value)
        {
            return false;
        }

        if (assignment.EndsAtUtc.HasValue && utcNow > assignment.EndsAtUtc.Value)
        {
            return false;
        }

        return true;
    }

    public static bool IsPlaylistScheduleActive(Playlist playlist, DateTime utcNow, DateTime localNow)
    {
        if (playlist.ScheduleStartUtc.HasValue && utcNow < playlist.ScheduleStartUtc.Value)
        {
            return false;
        }

        if (playlist.ScheduleEndUtc.HasValue && utcNow > playlist.ScheduleEndUtc.Value)
        {
            return false;
        }

        var dayBit = 1 << (int)localNow.DayOfWeek;
        if ((playlist.DaysOfWeekMask & dayBit) == 0)
        {
            return false;
        }

        if (TimeSpan.TryParse(playlist.DailyStartTime, out var start) &&
            TimeSpan.TryParse(playlist.DailyEndTime, out var end))
        {
            var timeOfDay = localNow.TimeOfDay;
            if (start <= end)
            {
                if (timeOfDay < start || timeOfDay > end)
                {
                    return false;
                }
            }
            else
            {
                // Cross-midnight window (e.g., 22:00 to 04:00)
                if (timeOfDay < start && timeOfDay > end)
                {
                    return false;
                }
            }
        }

        return true;
    }

    public static TimeZoneInfo ResolveTimeZone(string? timeZoneId)
    {
        if (string.IsNullOrWhiteSpace(timeZoneId))
        {
            return TimeZoneInfo.Utc;
        }

        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        }
        catch
        {
            return TimeZoneInfo.Utc;
        }
    }
}
