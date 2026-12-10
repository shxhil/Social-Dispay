import { useQuery } from '@tanstack/react-query'
import { Activity, MonitorCheck, PlayCircle } from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { fetchOverview } from '../../lib/socialDisplayService'
import { Card, Skeleton } from '../../components/ui/UiPrimitives'

export function AnalyticsPage() {
  const { session } = useAuth()
  const businessId = session?.activeBusinessId ?? ''

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-overview', businessId],
    queryFn: () => fetchOverview(businessId),
    enabled: Boolean(businessId)
  })

  if (isLoading || !data) {
    return <Skeleton className="h-72" />
  }

  const uptimeRate =
    data.totalDisplays === 0 ? 0 : Math.round((data.onlineDisplays / data.totalDisplays) * 100)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Playback Analytics</h1>
        <p className="mt-1 text-sm text-slate-400">
          Proof-of-play telemetry and screen health metrics across your locations.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-6">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Plays (Last 7 Days)</span>
            <PlayCircle className="h-4 w-4 text-indigo-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">
            {data.totalItemsPlayedLast7Days.toLocaleString()}
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Active Fleet Online</span>
            <MonitorCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{uptimeRate}%</p>
          <p className="mt-1 text-xs text-slate-500">
            {data.onlineDisplays} of {data.totalDisplays} screens reporting heartbeat
          </p>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400">
            <span>Audit Events Logged</span>
            <Activity className="h-4 w-4 text-sky-400" />
          </div>
          <p className="mt-3 text-3xl font-bold text-white">{data.recentActivities.length}</p>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="text-base font-semibold text-white">Audit Trail</h2>
        <div className="mt-4 divide-y divide-slate-800/80">
          {data.recentActivities.map((a) => (
            <div key={a.id} className="flex items-center justify-between py-3 text-sm">
              <div>
                <span className="font-medium text-slate-200">{a.summary}</span>
                <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                  {a.action}
                </span>
              </div>
              <span className="text-xs text-slate-500">{new Date(a.createdAtUtc).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
