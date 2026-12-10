# ASP.NET Core 9 Learning Guide — Social Display

This guide walks through every major feature using the 10-point architecture lens so you can study and extend the backend confidently.

---

## Feature 1: Multi-Tenant Authentication & Refresh Token Rotation (`AuthService`, `AuthController`, `AuthIdentityGateway`)

1. **Problem it solves:** Businesses need isolated workspaces where one user can belong to multiple stores with distinct roles (`Owner`, `Admin`, `Editor`, `Viewer`), while protecting long-lived sessions against token theft.
2. **Architecture:** `AuthController` (Api) → `AuthService` (Application) → `IAuthIdentityGateway` (`AuthIdentityGateway` in Infrastructure using ASP.NET Core Identity `UserManager<ApplicationUser>` + JWT signing).
3. **Data flow:** `RegisterRequest` → FluentValidation action filter → `AuthService.RegisterAsync` creates User + Business + Owner `BusinessMember` + `Subscription` + default `Playlist` → signs short-lived JWT (`business_id`, `tenant_role`) + opaque CSPRNG refresh token stored as SHA-256 hash.
4. **Database impact:** Writes to `AspNetUsers`, `businesses`, `business_members`, `subscriptions`, `playlists`, `refresh_tokens`, and `audit_logs`.
5. **Key classes:**
   - `AuthService`: Orchestrates registration, login, rotation, reuse detection, and tenant switching.
   - `AuthIdentityGateway`: Wraps `UserManager<ApplicationUser>` and `JwtSecurityTokenHandler` without leaking Identity framework types into Application.
   - `TenantContext`: Reads `business_id`, `sub`, `tenant_role`, or `device_id` claims from `HttpContext.User`.
6. **Why DTOs are required:** Entities contain sensitive fields (`PasswordHash`, `RefreshToken.TokenHash`). DTOs expose only safe fields and enforce explicit input contracts.
7. **Dependency Injection:** `AddScoped<AuthService>()` and `AddScoped<ITenantContext, TenantContext>()` ensure one tenant context per HTTP request.
8. **Async operations:** Every Identity and EF Core call (`FindByEmailAsync`, `SaveChangesAsync(ct)`) is `async/await` with `CancellationToken` so Kestrel threads aren't blocked during DB I/O.
9. **Error handling:** Domain exceptions (`ConflictException`, `UnauthorizedAppException`, `ForbiddenException`) bubble to `GlobalExceptionMiddleware` and serialize as RFC 9457 `ProblemDetails`.
10. **Practical flow:** On `/api/auth/refresh`, if a previously rotated refresh token is replayed, all active tokens in that `FamilyId` are immediately revoked.

---

## Feature 2: Content Library, Magic-Byte Upload & Instagram Provider (`MediaService`, `InstagramMediaProvider`, `IStorageService`)

1. **Problem it solves:** Businesses need safe direct image/video uploads (resilient to spoofed extensions) plus compliant Instagram Professional account sync and URL imports.
2. **Architecture:** `MediaController` → `MediaService` → `IStorageService` (`LocalFileStorageService` in dev, `SupabaseStorageService` in free cloud prod) & `ISocialMediaProvider` (`InstagramMediaProvider`).
3. **Data flow:** Multipart upload → extension + MIME + header magic-byte check → quota check against `Subscription.MaxStorageMb` → stream saved via `IStorageService` → `MediaSource` + `MediaItem` saved in SQLite/PostgreSQL.
4. **Database impact:** Splits origin metadata (`media_sources`) from signage catalog metadata (`media_items`), keeping tables normalized.
5. **Key classes:** `MediaService`, `LocalFileStorageService`, `SupabaseStorageService`, `InstagramMediaProvider`, `AesGcmTokenProtector`.
6. **Why DTOs are required:** `MediaItemDto` computes temporary signed stream URLs dynamically without storing expiring URLs in `MediaItem`.
7. **Dependency Injection:** Configuration switches `IStorageService` between `Local` and `Supabase` in `Infrastructure/DependencyInjection.cs` without changing a single line of `MediaService`.
8. **Async operations:** File streams copy asynchronously (`CopyToAsync(fileStream, ct)`), and `/api/media/stream` enables HTTP `Range` requests (`enableRangeProcessing: true`) for smooth video playback.
9. **Error handling:** Invalid magic bytes or exceeded quota throw `ValidationAppException` (HTTP 400); Meta copyright omissions mark `SyncStatus = Unavailable` with clear guidance instead of crashing sync.
10. **Security note:** `AesGcmTokenProtector` encrypts Instagram OAuth tokens using AES-256-GCM before persisting `SocialAccount`.

---

## Feature 3: Playlist Builder & Timezone-Aware Scheduling (`PlaylistService`, `PlaylistScheduleEvaluator`)

1. **Problem it solves:** Businesses need drag-and-drop ad sequencing, per-item durations, transitions, and time-of-day promotions (e.g., Breakfast vs Dinner menus).
2. **Architecture:** `PlaylistsController` → `PlaylistService` → `AppDbContext` + `IDisplayNotifier` (SignalR).
3. **Data flow:** Reorder requests update `SortOrder`, `DurationOverrideSeconds`, and `IsEnabled` in a single `SaveChangesAsync`, then push `PlaylistUpdated` to every affected `DisplayDevice`.
4. **Database impact:** Updates `playlists` and `playlist_items` (unique/indexed on `(PlaylistId, SortOrder)`).
5. **Key classes:** `PlaylistService`, `PlaylistScheduleEvaluator` (pure static scheduler evaluating UTC windows, business timezone, weekday bitmasks, and priority).
6. **Why DTOs are required:** `PlaylistDetailDto` flattens joined `PlaylistItem` + `MediaItem` + signed `MediaUrl` into one payload for the React DnD builder.
7. **Dependency Injection:** `IDisplayNotifier` (`SignalRDisplayNotifier` in `Api`) lets Application push SignalR events without referencing `Microsoft.AspNetCore.SignalR`.
8. **Async operations:** Eager loading (`Include`/`ThenInclude`) fetches the playlist graph in a single round-trip query.
9. **Error handling:** Cross-tenant item IDs throw `ValidationAppException` or `NotFoundException` due to EF Core Global Query Filters.

---

## Feature 4: Display Pairing, Scoped Device Tokens & Real-Time SignalR (`DisplayService`, `DisplayHub`)

1. **Problem it solves:** Lobby TVs must connect securely without storing an owner's admin password or JWT, stay updated in real time, and report online/offline status.
2. **Architecture:** `DisplaysController` + `DisplayHub` → `DisplayService` → `IDisplayNotifier` + `DisplayOfflineMonitorWorker`.
3. **Data flow:** Dashboard registers display (creates `deviceCode` + one-time hashed `pairingCode`) → TV submits code to `/api/displays/pair` (rate-limited) → receives long-lived scoped `DeviceToken` (`scope: display:playback`) → fetches `/manifest` and connects SignalR `/hubs/display`.
4. **Database impact:** Writes `display_devices`, `display_playlists`, and `playback_sessions`.
5. **Authorization separation:** `UserAccess` policy explicitly rejects tokens containing `scope=display:playback`, preventing a compromised TV browser from accessing `/api/playlists` or `/api/settings`.
