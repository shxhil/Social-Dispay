# Social Display

Web-based commercial digital signage platform for running business promotions, videos, posters, and eligible Instagram Reels/posts continuously on TVs and monitors.

## Free Hosting Stack ($0/month, Zero Credit Card)
- **Frontend:** React + TypeScript + Vite + Tailwind CSS → **Vercel** (`frontend/vercel.json`)
- **Backend + SignalR:** ASP.NET Core 9 + EF Core 9 → **Render Free Docker Web Service** (`Dockerfile`, `render.yaml`)
- **Database:** PostgreSQL on **Neon** or **Supabase** (local dev uses zero-config SQLite out of the box)
- **Media Storage:** **Supabase Storage** in production (local disk + HMAC signed streaming in dev)

## Quick Start (Local Development)

### 1. Run Backend API
```bash
dotnet restore SocialDisplay.sln
dotnet run --project src/SocialDisplay.Api
```
- API runs at `http://localhost:5080`
- OpenAPI Swagger UI: `http://localhost:5080/swagger`
- Health check: `http://localhost:5080/healthz`

### 2. Run Frontend
```bash
cd frontend
npm install
npm run dev
```
- Dashboard: `http://localhost:5173/app/overview`
- Display Player Route: `http://localhost:5173/display/{deviceCode}`

### 3. Run Everything with Docker Compose
```bash
docker compose up --build
```

See [docs/03-free-hosting-deployment.md](docs/03-free-hosting-deployment.md) for step-by-step free cloud deployment instructions.
