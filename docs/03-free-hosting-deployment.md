# Free Hosting Deployment Guide ($0/month, Zero Credit Card)

Social Display is architected so **every single layer** runs on genuinely free tiers without requiring a credit card.

---

## 1. Free Database: Neon PostgreSQL (or Supabase)
1. Create a free account at **Neon** (`https://neon.tech`) — 1 GB storage forever-free, **no credit card required**, never expires.
2. Create a database named `socialdisplay` and copy the PostgreSQL connection string:
   ```text
   Host=ep-xxx.us-east-2.aws.neon.tech;Database=socialdisplay;Username=neondb_owner;Password=YOUR_PASSWORD;SSL Mode=Require;Trust Server Certificate=true
   ```

---

## 2. Free Persistent Media Storage: Supabase Storage
Because free container hosts (like Render Free Tier) erase local container files on sleep/redeploy, store uploaded images and MP4s in **Supabase Storage** (1 GB free, no credit card):
1. Create a free project at **Supabase** (`https://supabase.com`).
2. Under **Storage**, create a bucket named `social-display-media` (keep it **Private** — our backend issues temporary signed URLs!).
3. Under **Project Settings → API**, copy:
   - `Project URL` → `Storage__SupabaseUrl`
   - `service_role` key → `Storage__SupabaseServiceKey` (keep secret on backend only!).

---

## 3. Free Backend API + SignalR: Render (Free Docker Service)
1. Push `social-display/` to a GitHub repository.
2. On **Render** (`https://render.com`), click **New → Blueprint** (or **New Web Service → Docker** pointing to `render.yaml`).
3. Select the **Free** plan (no credit card required) and set the secret env vars:
   - `ConnectionStrings__DefaultConnection` (your Neon connection string)
   - `Storage__SupabaseUrl`, `Storage__SupabaseServiceKey`, `Storage__SupabaseBucket`
   - `Cors__AllowedOrigins` (your Vercel URL, e.g., `https://social-display.vercel.app`)
   - *(Optional)* `Instagram__AppId`, `Instagram__AppSecret`, `Instagram__RedirectUri`
4. Render builds `Dockerfile`, exposes `/healthz`, and automatically runs EF Core PostgreSQL migrations on startup (`Database__AutoMigrate=true`).

> **Tip for Render Free Tier Sleep:** Render sleeps free services after 15 minutes of inactivity. Point a free monitor at `https://your-api.onrender.com/healthz` every 10 minutes during store hours using **cron-job.org** (free) — and even if the backend sleeps, connected TV screens keep playing from their cached manifest and auto-reconnect SignalR when woken up!

---

## 4. Free Frontend Hosting: Vercel
1. On **Vercel** (`https://vercel.com`), click **Add New → Project** and import your GitHub repository.
2. Set **Root Directory** to `frontend` (it reads `frontend/vercel.json` automatically for SPA routing).
3. Add Environment Variable:
   - `VITE_API_BASE_URL` = `https://your-api.onrender.com`
4. Click **Deploy**. Your dashboard (`/app/overview`) and TV playback URLs (`/display/TV-XXXXXX`) are live globally on HTTPS for **$0/month**!
