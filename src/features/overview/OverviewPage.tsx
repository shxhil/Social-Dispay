import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Activity, Film, HardDrive, Instagram, ListVideo, Plus, Tv, Upload } from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { fetchOverview } from '../../lib/socialDisplayService'
import { Badge, Button, Card, Skeleton } from '../../components/ui/UiPrimitives'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function OverviewPage() {
  const { session } = useAuth()
  const businessId = session?.activeBusinessId ?? ''

  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-overview', businessId],
    queryFn: () => fetchOverview(businessId),
    enabled: Boolean(businessId),
    refetchInterval: 30_000
  })

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <Card className="p-6 text-sm text-rose-300">
        Unable to load dashboard metrics. Verify your Supabase schema and environment variables.
      </Card>
    )
  }

  const storagePercent = Math.min(
    100,
    Math.round((data.storageUsedBytes / Math.max(1, data.storageQuotaMb * 1024 * 1024)) * 100)
  )

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Overview</h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time snapshot of your digital signage screens, media wall, and playback activity.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/app/media">
            <Button variant="secondary">
              <Upload className="h-4 w-4" />
              Upload Media
            </Button>
          </Link>
          <Link to="/app/displays">
            <Button>
              <Plus className="h-4 w-4" />
              Launch Screen
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Connected Displays</span>
            <Tv className="h-4 w-4 text-gold-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">
            {data.onlineDisplays} <span className="text-base font-normal text-slate-500">/ {data.totalDisplays}</span>
          </p>
          <div className="mt-3 flex gap-2 text-xs">
            <Badge tone="emerald">{data.onlineDisplays} Online</Badge>
            <Badge tone="slate">{data.offlineDisplays} Offline</Badge>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Media Items</span>
            <Film className="h-4 w-4 text-amethyst-300" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{data.totalMediaItems}</p>
          <p className="mt-3 text-xs text-slate-400">
            Stored on Supabase Storage
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Active Playlists</span>
            <ListVideo className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{data.activePlaylists}</p>
          <p className="mt-3 text-xs text-slate-400">
            {data.totalItemsPlayedLast7Days.toLocaleString()} plays in last 7 days
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">Storage Used</span>
            <HardDrive className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-3 text-2xl font-bold text-white">{formatBytes(data.storageUsedBytes)}</p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-gold-metallic" style={{ width: `${storagePercent}%` }} />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {storagePercent}% of {data.storageQuotaMb} MB free plan quota
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6">
          <h2 className="text-base font-semibold text-white">Quick Actions</h2>
          <p className="mt-1 text-xs text-slate-400">Launch your signage wall in under 3 minutes.</p>
          <div className="mt-5 space-y-3">
            <Link
              to="/app/media"
              className="flex items-center justify-between rounded-xl border border-gold-400/15 bg-slate-950/65 p-3.5 text-sm transition hover:border-gold-400/45 hover:bg-slate-900/80"
            >
              <span className="flex items-center gap-3 font-medium text-slate-200">
                <Upload className="h-4 w-4 text-gold-400" />
                Upload Video or Poster
              </span>
              <span className="text-xs text-slate-500">MP4 / PNG</span>
            </Link>
            <Link
              to="/app/playlists"
              className="flex items-center justify-between rounded-xl border border-gold-400/15 bg-slate-950/65 p-3.5 text-sm transition hover:border-gold-400/45 hover:bg-slate-900/80"
            >
              <span className="flex items-center gap-3 font-medium text-slate-200">
                <ListVideo className="h-4 w-4 text-sky-400" />
                Build Ad Playlist
              </span>
              <span className="text-xs text-slate-500">Drag & Drop</span>
            </Link>
            <Link
              to="/app/social"
              className="flex items-center justify-between rounded-xl border border-gold-400/15 bg-slate-950/65 p-3.5 text-sm transition hover:border-gold-400/45 hover:bg-slate-900/80"
            >
              <span className="flex items-center gap-3 font-medium text-slate-200">
                <Instagram className="h-4 w-4 text-pink-400" />
                Instagram Info & Rules
              </span>
              <span className="text-xs text-slate-500">Meta API</span>
            </Link>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Recent Activity</h2>
            <Activity className="h-4 w-4 text-slate-500" />
          </div>
          {data.recentActivities.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">No recent activities recorded yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-slate-800/80">
              {data.recentActivities.map((act) => (
                <div key={act.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-200">{act.summary}</p>
                    <p className="text-xs text-slate-500">{act.action} • {act.entityType}</p>
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(act.createdAtUtc).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
