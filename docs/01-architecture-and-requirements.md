# Social Display — Phase 1: Requirements, Architecture & Free-Hosting Specification

## 1. Free-Hosting Stack Architecture (Zero Cost, No Credit Card Required)

Because the primary operational constraint is **100% free hosting**, the deployment topology splits responsibilities across specialized free-tier platforms:

| Layer | Technology | Development | Free Production Host | Cost & Card Policy |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend SPA** | React 19 + TypeScript + Vite + Tailwind CSS | Vite dev server | **Vercel** (`vercel.json` SPA rewrites) | Free Hobby tier, no credit card |
| **Backend API + SignalR** | ASP.NET Core 9 Web API + SignalR | Kestrel (`localhost:5080`) | **Render Free Web Service (Docker)** or **Hugging Face Spaces / Northflank** | Free tier, no credit card |
| **Database** | EF Core 9 + ASP.NET Core Identity | **SQLite** (zero-config local file) | **Neon** or **Supabase PostgreSQL** | Forever-free tier (1 GB / 500 MB), no credit card |
| **Media Storage** | `IStorageService` abstraction | Local disk (`./storage`) + signed Range endpoint | **Supabase Storage** (or Cloudflare R2) | 1 GB free on Supabase, no credit card |
| **Social Integrations** | Official Meta APIs (`ISocialMediaProvider`) | Direct uploads + Instagram OAuth/oEmbed | Meta Developer App (free) | Free official APIs |

### Resiliency for Free-Tier Backend Spin-Downs
Free container hosts like Render sleep after ~15 minutes of HTTP inactivity:
1. Lightweight `/healthz` endpoint allows a free external monitor (e.g., cron-job.org every 10 minutes during business hours) to keep the API warm.
2. TV screens (`/display/{deviceCode}`) cache the latest playback manifest locally (`localStorage` + browser `Cache` API) and reconnect SignalR automatically (`withAutomaticReconnect`), so screens never freeze or go black if the backend restarts.

---

## 2. Functional Requirements

### A. Authentication & Multi-Tenancy
- User registration automatically creates an initial `Business` tenant and assigns `Owner` role in `BusinessMember`.
- Login issues a short-lived **JWT Access Token** (15 min) plus a rotated **Refresh Token** stored as SHA-256 hash in DB and delivered via `HttpOnly` cookie (with JSON fallback when cross-origin cookies are blocked by third-party cookie restrictions in browsers—Wait: important for Vercel + Render cross-domain deployments!).
  > **Cross-Origin Free Hosting Note:** Because Vercel (`*.vercel.app`) and Render (`*.onrender.com`) live on different root domains, modern browsers block `SameSite=Strict` third-party cookies across domains (`SameSite=None; Secure` works on HTTPS, or explicit rotated refresh token storage in memory/session). We configure `SameSite=None; Secure` in HTTPS production AND support explicit refresh-token rotation headers/body fallback when configured, while keeping strict SHA-256 hashing and reuse detection on the server.
- Password reset flow (secure token generation via Identity; email provider logs reset links cleanly in dev and supports SMTP in prod).
- Multi-tenant role-based authorization (`Owner`, `Admin`, `Editor`, `Viewer`).

### B. Business Dashboard (`/app`)
- Overview metrics: Total displays, online/offline counts, total media items, active playlists, storage usage, recent `AuditLog` entries, quick actions.

### C. Content Management
- Direct image upload (`.jpg`, `.jpeg`, `.png`, `.webp` — max 10 MB) and video upload (`.mp4`, `.webm` — max 100 MB), validated by extension, MIME type, and file header magic bytes.
- Official Instagram Account OAuth (`Instagram API with Instagram Login`) for Business/Creator accounts (`instagram_business_basic`), importing eligible posts/Reels, refreshing ephemeral `media_url` links, and flagging media omitted by Meta due to copyrighted audio.
- Manual Instagram Post/Reel URL addition with strict URL validation (`instagram.com/p/...`, `instagram.com/reel/...`, `instagram.com/tv/...`) and official `oEmbed` support when Meta App Review credentials are configured.

### D. Playlist Management
- CRUD playlists, drag-and-drop item ordering (`sort_order`), per-item duration overrides, enable/disable toggles, transition effects (`Cut`, `Fade`, `Slide`), continuous looping, and optional time/day-of-week scheduling evaluated against the business's timezone.

### E. Display Management & Pairing
- Register screens, generate short-lived single-use 8-char pairing codes (rate-limited, 10-minute expiry), exchange via `/api/displays/pair` for a scoped Device Token (`scope: display:playback`).
- Real-time SignalR push for playlist updates, reload, play/pause, next/prev, mute, volume, and live online/offline heartbeat tracking.

### F. Standalone Playback Engine (`/display/{deviceCode}`)
- Completely independent from dashboard routes/auth.
- Explicit **"Start Display"** activation screen unlocking Fullscreen API, Screen Wake Lock API, and `<video>` audio playback.
- Configurable audio mode (`Muted`, `UnmutedAfterActivation`) and volume (`0–100`).
- Dual-slot preloader preventing black flicker between transitions; adaptive `16:9` landscape and `9:16` portrait framing with ambient blurred fill for portrait Reels on widescreen TVs.

---

## 3. Non-Functional Requirements
- **Security:** Tenant isolation via EF Core Global Query Filters (`BusinessId == _tenantContext.BusinessId`), encrypted OAuth tokens via ASP.NET Core Data Protection, magic-byte file verification, strict rate limiting on auth & pairing endpoints, RFC 9457 `ProblemDetails` error responses without stack trace leakage.
- **Maintainability:** Clean Architecture (`Domain` → `Application` → `Infrastructure` → `Api`), thin controllers, FluentValidation, Serilog structured logging.
- **Testability:** Unit tests for business/validation/scheduling rules and ASP.NET Core integration tests verifying auth, multi-tenancy, media upload, playlists, and pairing flows.
