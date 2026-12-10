# Social Display

Web-based commercial digital signage platform for running business promotions, Reels/videos with sound, posters, and eligible Instagram links continuously on browsers, laptops, iPads, and tablets.

## 100% Free Stack (Vercel + Supabase Only)
- **Frontend & SPA Routing:** React 18 + TypeScript + Vite + Tailwind CSS → **Vercel** (`vercel.json`)
- **Database, Auth, Storage & Realtime:** **Supabase** (PostgreSQL + RLS, Supabase Auth, Supabase Storage `social-display-media`, and Supabase Realtime Broadcasts)
- **Zero Render, zero Neon, zero Docker required.**

## Setup & Deploy in 3 Steps

### 1. Run the Database Schema in Supabase
1. Open your Supabase Project → **SQL Editor**.
2. Paste and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
   - Creates all tables, multi-tenant Row-Level Security policies, `social-display-media` storage bucket + policies, and secure pairing/playback RPC functions.

### 2. Deploy to Vercel
1. Import `shxhil/Social-Dispay` in [Vercel](https://vercel.com/new) (leave **Root Directory** at `./`).
2. Add two Environment Variables from Supabase (**Project Settings → Data API / API Keys**):
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = your Supabase Publishable (`sb_publishable_...`) or `anon` key
3. Click **Deploy**.

### 3. Local Development
```bash
npm install
# Copy .env.example to .env and fill VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
npm run dev
```
Run tests & build:
```bash
npm test
npm run build
```
