import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Instagram, RefreshCw, ShieldCheck, Unplug } from 'lucide-react'
import { apiRequest, ApiError } from '../../lib/apiClient'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Skeleton } from '../../components/ui/UiPrimitives'
import type { SocialAccount, SocialConnectUrl, SocialSyncResult } from '../../types/api'

export function SocialAccountsPage() {
  const queryClient = useQueryClient()
  const [statusBanner, setStatusBanner] = useState<string | null>(null)
  const [disconnectTarget, setDisconnectTarget] = useState<SocialAccount | null>(null)

  const { data: accounts, isLoading } = useQuery({
    queryKey: ['social-accounts'],
    queryFn: () => apiRequest<SocialAccount[]>('/api/social-accounts')
  })

  const connectMutation = useMutation({
    mutationFn: () => apiRequest<SocialConnectUrl>('/api/social-accounts/instagram/connect-url'),
    onSuccess: (res) => {
      if (res.isProviderConfigured && res.authorizationUrl) {
        window.location.href = res.authorizationUrl
      } else {
        setStatusBanner(res.instructions)
      }
    },
    onError: (err) => setStatusBanner(err instanceof ApiError ? err.detail : 'Unable to start Instagram OAuth.')
  })

  const syncMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<SocialSyncResult>(`/api/social-accounts/${id}/sync`, { method: 'POST' }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['social-accounts'] })
      void queryClient.invalidateQueries({ queryKey: ['media'] })
      setStatusBanner(res.message)
    },
    onError: (err) => setStatusBanner(err instanceof ApiError ? err.detail : 'Sync failed.')
  })

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/social-accounts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['social-accounts'] })
      setDisconnectTarget(null)
    }
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Social Accounts</h1>
          <p className="mt-1 text-sm text-slate-400">
            Connect your Instagram Business or Creator account via official Meta OAuth.
          </p>
        </div>
        <Button onClick={() => connectMutation.mutate()} disabled={connectMutation.isPending}>
          <Instagram className="h-4 w-4" />
          Connect Instagram Professional
        </Button>
      </div>

      {/* Meta Policy & Copyrighted Audio Advisory */}
      <Card className="border-indigo-500/20 bg-indigo-500/5 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-indigo-400" />
          <div className="text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-white">Official Meta Policy & Audio Rules</p>
            <p className="mt-1">
              Social Display uses Meta&apos;s official <strong>Instagram API with Instagram Login</strong> (never unauthorized scraping). Only <strong>Business or Creator</strong> accounts are supported by Meta. If a Reel includes copyrighted commercial music, Meta may omit the raw video stream URL—in that case, upload your original exported MP4 directly into the Content Library.
            </p>
          </div>
        </div>
      </Card>

      {statusBanner && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-48" />
      ) : !accounts || accounts.length === 0 ? (
        <EmptyState
          icon={<Instagram className="h-6 w-6" />}
          title="No Instagram accounts connected"
          description="Connect a Professional Instagram account to sync eligible Reels and posts, or upload videos/posters directly in Content Library."
          action={<Button onClick={() => connectMutation.mutate()}>Connect Instagram</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.map((acc) => (
            <Card key={acc.id} className="p-6">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white">@{acc.username}</h3>
                    <Badge tone={acc.status === 'Connected' ? 'emerald' : 'amber'}>{acc.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {acc.platform} • {acc.accountType}
                    {acc.lastSyncedAtUtc ? ` • Last synced ${new Date(acc.lastSyncedAtUtc).toLocaleString()}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => setDisconnectTarget(acc)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                  title="Disconnect"
                >
                  <Unplug className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-5 flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => syncMutation.mutate(acc.id)}
                  disabled={syncMutation.isPending}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {syncMutation.isPending ? 'Syncing...' : 'Sync Posts & Reels'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(disconnectTarget)}
        title="Disconnect Account?"
        message={`Disconnect @${disconnectTarget?.username}? Its encrypted OAuth token will be deleted.`}
        confirmLabel="Disconnect"
        loading={disconnectMutation.isPending}
        onCancel={() => setDisconnectTarget(null)}
        onConfirm={() => disconnectTarget && disconnectMutation.mutate(disconnectTarget.id)}
      />
    </div>
  )
}

export function InstagramCallbackPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const code = params.get('code')
    const state = params.get('state')
    if (!code || !state) {
      setError('Missing authorization code or state from Instagram.')
      return
    }

    apiRequest('/api/social-accounts/instagram/callback', {
      method: 'POST',
      body: JSON.stringify({ code, state })
    })
      .then(() => navigate('/app/social', { replace: true }))
      .catch((err) => setError(err instanceof ApiError ? err.detail : 'Failed to complete Instagram login.'))
  }, [params, navigate])

  return (
    <Card className="mx-auto mt-16 max-w-md p-8 text-center">
      {error ? (
        <>
          <p className="text-sm text-rose-300">{error}</p>
          <Button className="mt-4" onClick={() => navigate('/app/social')}>Back to Social Accounts</Button>
        </>
      ) : (
        <p className="text-sm text-slate-300">Completing secure Instagram connection...</p>
      )}
    </Card>
  )
}
