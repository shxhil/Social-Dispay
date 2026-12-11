# Social Display

**Social Display** is a free-tier-friendly, commercial SaaS digital signage web application that lets businesses (cafes, retail shops, salons, gyms, event venues) turn any browser—especially **old iPads, Android tablets, smartphones, and laptops**—into a continuous full-screen promotional and Reels ad wall with audio support.

Instead of mimicking an Instagram feed UI or relying on unstable, policy-violating profile scraping, Social Display provides a multi-tenant cloud workspace where owners upload promotional videos/images or add policy-compliant individual Instagram Post/Reel links, organize scheduled playlists, and drive live displays in real time.

---

## Architecture (100% Free Cloud Stack)

Social Display runs without a custom backend server, Docker container, Render dyno, or separate Neon database:

| Layer | Technology | Free Hosting |
| :--- | :--- | :--- |
| **Frontend & SPA Routing** | React 18, TypeScript, Vite 6, Tailwind CSS 3, TanStack Query, `@dnd-kit` | **Vercel** ([`vercel.json`](vercel.json)) |
| **Auth & Multi-Tenancy** | Supabase Auth + PostgreSQL Row Level Security (RLS) | **Supabase** |
| **Database & Secure Pairing RPCs** | PostgreSQL (`SECURITY DEFINER` RPCs for pairing & manifests) | **Supabase** ([`001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)) |
| **Media Storage** | Supabase Storage bucket `social-display-media` | **Supabase** |
| **Live Sync & Remote Control** | Supabase Realtime (`Broadcast` & `postgres_changes`) | **Supabase** |

---

## Key Features

### 1. Multi-Tenant Business Workspace
- Email/password registration and sign-in (`Supabase Auth`) with workspace auto-creation (`register_workspace` RPC) whether email confirmation is enabled or disabled.
- Business isolation via Row-Level Security (`is_business_member` & `has_business_role`) and role-gated mutations (`Owner`, `Admin`, `Editor`).
- Sidebar navigation: **Overview**, **Content Library**, **Playlists**, **Displays**, **Social Accounts**, **Analytics**, and **Settings**.

### 2. Policy-Compliant Content Library
- **Direct Media Upload (`UploadedFile`):**
  - **Images:** `.jpg`, `.jpeg`, `.png`, `.webp` (up to **10 MB** per file)
  - **Videos / Exported Reels:** `.mp4`, `.webm` (up to **100 MB** per file)
  - Client-side extension, MIME, and **magic-byte header verification** (`src/lib/validation.ts`) before uploading to `<businessId>/...` in Supabase Storage.
- **Individual Instagram Links (`InstagramOEmbedUrl`):**
  - Accepts valid individual Post (`/p/...`), Reel (`/reel/...`, `/reels/...`), and `/tv/...` URLs and embeds them cleanly.
  - **Meta Policy Compliance:** Arbitrary Instagram profile URLs cannot be scraped and are explicitly rejected with guidance to upload exported MP4 Reels directly for full-screen native video + guaranteed audio.

### 3. Playlist Builder & Scheduling
- Drag-and-drop reordering (`@dnd-kit`), per-item duration overrides, enable/disable toggles, loop control, and transition effects (`Fade`, `Slide`, etc.).
- Time-of-day and day-of-week schedule helpers (`isDailyScheduleActive`, including cross-midnight windows).

### 4. Standalone Browser / iPad Playback Engine (`/display/:deviceCode`)
Designed specifically so you **do not need a Smart TV**:
- **1-Click Screen Launch:** Click **Launch Screen** in **Dashboard → Displays** to open `/display/:deviceCode#pair=<CODE>` and auto-pair in one step, or enter an 8-character pairing code manually (`generate_display_pairing_code` + `pair_display_device` RPCs with SHA-256 hashed secrets).
- **Audio Continuity on iOS / Old iPads:** Reuses a single persistent `<video>` DOM element across playlist transitions so a single user tap unlocks audio across consecutive videos/Reels. Includes a `SILENT_PROBE_WAV` check for browsers that allow autoplay with sound, falling back cleanly to a **Start Display** activation screen when a gesture is required.
- **PWA Full-Screen & Offline App Mode:** [`index.html`](index.html), [`public/manifest.webmanifest`](public/manifest.webmanifest), and [`public/sw.js`](public/sw.js) enable installable standalone fullscreen mode and offline app shell boot on iPads, phones, and laptops.
- **Offline Media Vault & Reconnect Sync:** [`offlineMediaCache.ts`](src/lib/offlineMediaCache.ts) downloads uploaded videos, images, and logos once into browser Cache Storage (`sd-media-vault-v1`), loops continuously with zero network usage in dead zones, queues play telemetry locally (`sd_pending_telemetry_<CODE>`), and auto-syncs manifest changes when connectivity returns.
- **Live Remote Control:** Instant playlist refreshes (`PlaylistUpdated`) and remote commands (`play`, `pause`, `next`, `previous`, `mute`, `unmute`, `set_volume`, `reload`) over Supabase Realtime `Broadcast` (`display:<CODE>`).

---

## Project Structure

```text
e:\purple\social-display\
├── index.html                           # Mobile/iPad PWA meta tags & root mount
├── package.json                         # React 18, Vite 6, Supabase SDK, Vitest
├── vercel.json                          # SPA fallback rewrite rules for Vercel
├── .env.example                         # Required Vite public env vars
├── public/
│   └── manifest.webmanifest             # PWA standalone display manifest
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql       # Tables, RLS policies, Storage policies & RPCs
└── src/
    ├── App.tsx                          # Routes (/login, /register, /app/*, /display/:deviceCode)
    ├── app/AuthContext.tsx              # Supabase Auth state & business membership bootstrap
    ├── components/
    │   ├── layout/DashboardLayout.tsx   # Responsive sidebar & workspace switcher
    │   └── ui/UiPrimitives.tsx          # Cards, Badges, Buttons, Modals, Dialogs, Skeletons
    ├── features/
    │   ├── auth/AuthPages.tsx           # Login & Register views
    │   ├── overview/OverviewPage.tsx    # Live stats, storage meter & recent activity
    │   ├── media/MediaLibraryPage.tsx   # File upload & Instagram URL importer
    │   ├── playlists/PlaylistsPage.tsx  # Drag-and-drop playlist builder
    │   ├── displays/DisplaysPage.tsx    # Pairing, Launch Screen & live remote controls
    │   ├── social/SocialAccountsPage.tsx# Meta policy notice & account status
    │   ├── analytics/AnalyticsPage.tsx  # 7-day proof-of-play & audit trail
    │   ├── settings/SettingsPage.tsx    # Branding, logo upload, transition & audio defaults
    │   └── player/DisplayPlayerPage.tsx # Full-screen continuous playback engine
    ├── lib/
    │   ├── supabase.ts                  # Supabase client & social-display-media URL helper
    │   ├── realtime.ts                  # Supabase Realtime Broadcast sender
    │   ├── socialDisplayService.ts      # Supabase queries, uploads & RPC wrappers
    │   ├── validation.ts                # File/MIME/magic-byte checks, IG URL & schedule logic
    │   └── validation.test.ts           # Vitest unit tests
    └── types/api.ts                     # Shared TypeScript interfaces
```

---

## Database Schema Overview

Defined in [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql):
- **Tables:** `businesses`, `business_members`, `social_accounts`, `media_items`, `playlists`, `playlist_items`, `display_devices`, `playback_sessions`, `audit_logs`
- **Storage Bucket:** `social-display-media` (public read for display devices; authenticated business member insert/delete under `<business_id>/...`)
- **RPC Functions:** `register_workspace`, `generate_display_pairing_code`, `pair_display_device`, `get_display_manifest`, `record_display_telemetry`

---

## Setup & Deployment Guide

### Step 1: Initialize Supabase Database & Storage
1. Open your Supabase Dashboard → **SQL Editor → New query**.
2. Paste the entire contents of [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) and click **Run**.
   - If Supabase prompts about a *"destructive operation"*, that is triggered by `drop policy if exists` (used so the script is safely re-runnable)—confirm **Run this query**.
   - **If you see `ERROR: 42501: must be owner of table objects`:** your SQL Editor session is blocked from altering policies on `storage.objects`. In that case:
     1. Run lines **1–272** and **296–572** in SQL Editor (skipping only lines `274–294`), **and**
     2. Create the bucket policies manually under **Storage → Policies** on `social-display-media` (`SELECT` public where `bucket_id = 'social-display-media'`, and `INSERT` / `DELETE` for `authenticated` matching `(storage.foldername(name))[1]` to a valid business member role).

### Step 2: Deploy Frontend to Vercel
1. Go to [Vercel New Project](https://vercel.com/new) and import your GitHub repository (`shxhil/Social-Dispay`).
2. Leave **Root Directory** as `./` (Framework Preset: **Vite**).
3. Add these two environment variables (copied from Supabase **Project Settings → API Keys**):
   - `VITE_SUPABASE_URL` = `https://<your-project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = your Publishable (`sb_publishable_...`) or `anon` key
4. Click **Deploy**.

### Step 3: Local Development & Testing
```bash
npm install
# Copy .env.example to .env and fill in VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
npm run dev
```

Run unit tests and production build verification:
```bash
npm test         # Runs Vitest (src/lib/validation.test.ts)
npm run build    # Type-checks (tsc -b) and builds production bundle via Vite
```
