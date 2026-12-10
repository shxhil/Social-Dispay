import React, { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ExternalLink,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Tv,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { apiRequest, getStoredSession } from '../../lib/apiClient'
import { createDisplayHubConnection } from '../../lib/signalrClient'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Skeleton } from '../../components/ui/UiPrimitives'
import type {
  AudioMode,
  DisplayDevice,
  DisplayOrientation,
  PlaylistSummary,
  RegisterDisplayResponse
} from '../../types/api'

export function DisplaysPage() {
  const { session } = useAuth()
  const queryClient = useQueryClient()

  const [registerOpen, setRegisterOpen] = useState(false)
  const [pairingResult, setPairingResult] = useState<RegisterDisplayResponse | null>(null)
  const [editTarget, setEditTarget] = useState<DisplayDevice | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DisplayDevice | null>(null)

  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [orientation, setOrientation] = useState<DisplayOrientation>('Landscape')
  const [audioMode, setAudioMode] = useState<AudioMode>('UnmutedAfterActivation')
  const [defaultPlaylistId, setDefaultPlaylistId] = useState('')

  const { data: displays, isLoading } = useQuery({
    queryKey: ['displays'],
    queryFn: () => apiRequest<DisplayDevice[]>('/api/displays')
  })

  const { data: playlists } = useQuery({
    queryKey: ['playlists'],
    queryFn: () => apiRequest<PlaylistSummary[]>('/api/playlists')
  })

  // Live SignalR status updates for online/offline badges
  useEffect(() => {
    if (!session?.accessToken) return
    let cancelled = false
    const conn = createDisplayHubConnection(() => getStoredSession()?.accessToken ?? session.accessToken)
    conn.on('DisplayStatusChanged', () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
    })
    const startTimer = window.setTimeout(() => {
      if (!cancelled) {
        conn.start().catch(() => {})
      }
    }, 50)
    return () => {
      cancelled = true
      window.clearTimeout(startTimer)
      if (conn.state !== 'Disconnected') {
        void conn.stop()
      }
    }
  }, [session?.accessToken, queryClient])

  const registerMutation = useMutation({
    mutationFn: () =>
      apiRequest<RegisterDisplayResponse>('/api/displays', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          location: location.trim() || null,
          orientation,
          audioMode,
          volumePercent: 80,
          defaultPlaylistId: defaultPlaylistId || null
        })
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] })
      setRegisterOpen(false)
      setPairingResult(res)
      setName('')
      setLocation('')
    }
  })

  const regenCodeMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<RegisterDisplayResponse>(`/api/displays/${id}/regenerate-pairing-code`, { method: 'POST' }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setPairingResult(res)
    }
  })

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string
      name: string
      location?: string | null
      orientation: DisplayOrientation
      audioMode: AudioMode
      volumePercent: number
      playlistId?: string
    }) =>
      apiRequest<DisplayDevice>(`/api/displays/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: payload.name,
          location: payload.location,
          orientation: payload.orientation,
          audioMode: payload.audioMode,
          volumePercent: payload.volumePercent,
          playlistAssignments: payload.playlistId
            ? [{ playlistId: payload.playlistId, priority: 0, isDefault: true, startsAtUtc: null, endsAtUtc: null }]
            : []
        })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setEditTarget(null)
    }
  })

  const commandMutation = useMutation({
    mutationFn: ({ id, command, volumePercent }: { id: string; command: string; volumePercent?: number }) =>
      apiRequest<void>(`/api/displays/${id}/commands`, {
        method: 'POST',
        body: JSON.stringify({ command, volumePercent: volumePercent ?? null })
      })
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/displays/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setDeleteTarget(null)
    }
  })

  const launchInBrowser = async (id: string) => {
    const popup = window.open('about:blank', '_blank')
    try {
      const res = await apiRequest<RegisterDisplayResponse>(`/api/displays/${id}/regenerate-pairing-code`, {
        method: 'POST'
      })
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      const targetUrl = `${res.displayRoutePath}#pair=${res.oneTimePairingCode}`
      if (popup) {
        popup.location.href = targetUrl
      } else {
        setPairingResult(res)
      }
    } catch {
      popup?.close()
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Displays & Screens</h1>
          <p className="mt-1 text-sm text-slate-400">
            Launch your ad wall in any browser, iPad, phone, or TV and control playback live.
          </p>
        </div>
        <Button onClick={() => setRegisterOpen(true)}>
          <Plus className="h-4 w-4" />
          Register Display
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>
      ) : !displays || displays.length === 0 ? (
        <EmptyState
          icon={<Tv className="h-6 w-6" />}
          title="No display screens connected"
          description="Register a TV or monitor, open its dedicated /display/{code} URL on the screen browser, and enter the one-time pairing code."
          action={<Button onClick={() => setRegisterOpen(true)}>Register First Screen</Button>}
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {displays.map((d) => (
            <Card key={d.id} className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-base font-semibold text-white">{d.name}</h3>
                    <Badge
                      tone={
                        d.status === 'Online'
                          ? 'emerald'
                          : d.status === 'PendingPairing'
                            ? 'amber'
                            : 'slate'
                      }
                    >
                      {d.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {d.location || 'Unspecified location'} • {d.orientation} • Code:{' '}
                    <span className="font-mono text-indigo-400">{d.deviceCode}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <a
                    href={`/display/${d.deviceCode}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Open TV Player Route"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                  <button
                    onClick={() => setEditTarget(d)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Display Settings"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(d)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">Assigned Playlist:</span>
                  <span className="font-medium text-white">
                    {d.assignedPlaylists[0]?.playlistName ?? 'None assigned'}
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span className="text-slate-500">Audio:</span>
                  <span>{d.audioMode === 'Muted' ? 'Muted' : `Enabled (${d.volumePercent}%)`}</span>
                </div>
              </div>

              {/* Remote Playback Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ id: d.id, command: 'previous' })}>
                    <SkipBack className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ id: d.id, command: 'play' })}>
                    <Play className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ id: d.id, command: 'pause' })}>
                    <Pause className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ id: d.id, command: 'next' })}>
                    <SkipForward className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      commandMutation.mutate({
                        id: d.id,
                        command: d.audioMode === 'Muted' ? 'unmute' : 'mute'
                      })
                    }
                  >
                    {d.audioMode === 'Muted' ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ id: d.id, command: 'reload' })}>
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => regenCodeMutation.mutate(d.id)}>
                    <KeyRound className="h-3.5 w-3.5" />
                    Pairing Code
                  </Button>
                  <Button size="sm" onClick={() => void launchInBrowser(d.id)}>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Launch Screen
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Register Modal */}
      <Modal open={registerOpen} title="Register New Display" onClose={() => setRegisterOpen(false)}>
        <form
          onSubmit={(e: React.FormEvent) => {
            e.preventDefault()
            registerMutation.mutate()
          }}
          className="space-y-4"
        >
          <div>
            <label className="text-xs font-medium text-slate-300">Display Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Main Window TV"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Location</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ground Floor Counter"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-300">Orientation</label>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as DisplayOrientation)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="Landscape">Landscape (16:9)</option>
                <option value="Portrait">Portrait (9:16)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Audio Preference</label>
              <select
                value={audioMode}
                onChange={(e) => setAudioMode(e.target.value as AudioMode)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="UnmutedAfterActivation">Audio On After Click</option>
                <option value="Muted">Always Muted</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Default Playlist</label>
            <select
              value={defaultPlaylistId}
              onChange={(e) => setDefaultPlaylistId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">Assign later</option>
              {playlists?.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRegisterOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={registerMutation.isPending}>Generate Pairing Code</Button>
          </div>
        </form>
      </Modal>

      {/* Pairing Code Display Modal */}
      <Modal open={Boolean(pairingResult)} title="Screen Pairing Instructions" onClose={() => setPairingResult(null)}>
        {pairingResult && (
          <div className="space-y-4">
            <p className="text-sm text-slate-300">
              Open the dedicated display player URL on your TV or kiosk browser and enter this one-time pairing code (valid for 15 minutes):
            </p>
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5 text-center">
              <p className="text-xs uppercase tracking-wider text-indigo-300">Pairing Code</p>
              <p className="mt-2 font-mono text-3xl font-bold tracking-[0.25em] text-white">
                {pairingResult.oneTimePairingCode}
              </p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-xs">
              <span className="truncate font-mono text-slate-300">{pairingResult.displayRoutePath}</span>
              <a
                href={`${pairingResult.displayRoutePath}#pair=${pairingResult.oneTimePairingCode}`}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 font-semibold text-indigo-400 hover:text-indigo-300"
              >
                Auto-Pair & Open Screen →
              </a>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-400">
              <p className="font-semibold text-slate-200">Want unattended auto-sound on TV boot?</p>
              <p className="mt-1">
                In Chrome/Edge on the TV, open Site Settings → set <strong>Sound = Allow</strong>, or launch with:{' '}
                <code className="break-all text-indigo-300">
                  chrome.exe --kiosk &quot;{window.location.origin}{pairingResult.displayRoutePath}&quot; --autoplay-policy=no-user-gesture-required
                </code>
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Display Modal */}
      <Modal open={Boolean(editTarget)} title="Configure Display" onClose={() => setEditTarget(null)}>
        {editTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updateMutation.mutate({
                id: editTarget.id,
                name: editTarget.name,
                location: editTarget.location,
                orientation: editTarget.orientation,
                audioMode: editTarget.audioMode,
                volumePercent: editTarget.volumePercent,
                playlistId: editTarget.assignedPlaylists[0]?.playlistId
              })
            }}
            className="space-y-4"
          >
            <div>
              <label className="text-xs font-medium text-slate-300">Name</label>
              <input
                value={editTarget.name}
                onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Assigned Playlist</label>
              <select
                value={editTarget.assignedPlaylists[0]?.playlistId ?? ''}
                onChange={(e) => {
                  const pl = playlists?.find((p) => p.id === e.target.value)
                  setEditTarget({
                    ...editTarget,
                    assignedPlaylists: pl
                      ? [{ playlistId: pl.id, playlistName: pl.name, priority: 0, isDefault: true }]
                      : []
                  })
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="">None</option>
                {playlists?.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-300">Orientation</label>
                <select
                  value={editTarget.orientation}
                  onChange={(e) => setEditTarget({ ...editTarget, orientation: e.target.value as DisplayOrientation })}
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="Landscape">Landscape</option>
                  <option value="Portrait">Portrait</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-300">Volume ({editTarget.volumePercent}%)</label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={editTarget.volumePercent}
                  onChange={(e) => setEditTarget({ ...editTarget, volumePercent: Number(e.target.value) })}
                  className="mt-3 w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>Save</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Display?"
        message={`Unpair and delete "${deleteTarget?.name}"?`}
        confirmLabel="Remove"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  )
}
