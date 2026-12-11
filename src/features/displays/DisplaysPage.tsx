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
import {
  deleteDisplay,
  fetchDisplays,
  fetchPlaylists,
  regeneratePairingCode,
  registerDisplay,
  sendDisplayCommand,
  updateDisplay
} from '../../lib/socialDisplayService'
import { supabase } from '../../lib/supabase'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Skeleton } from '../../components/ui/UiPrimitives'
import type {
  AudioMode,
  DisplayDevice,
  DisplayOrientation,
  RegisterDisplayResponse
} from '../../types/api'

export function DisplaysPage() {
  const { session } = useAuth()
  const businessId = session?.activeBusinessId ?? ''
  const userId = session?.userId ?? ''
  const queryClient = useQueryClient()

  const [registerOpen, setRegisterOpen] = useState(false)
  const [pairingResult, setPairingResult] = useState<RegisterDisplayResponse | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const [editTarget, setEditTarget] = useState<DisplayDevice | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DisplayDevice | null>(null)

  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [orientation, setOrientation] = useState<DisplayOrientation>('Landscape')
  const [audioMode, setAudioMode] = useState<AudioMode>('UnmutedAfterActivation')
  const [defaultPlaylistId, setDefaultPlaylistId] = useState('')

  const { data: displays, isLoading } = useQuery({
    queryKey: ['displays', businessId],
    queryFn: () => fetchDisplays(businessId),
    enabled: Boolean(businessId)
  })

  const { data: playlists } = useQuery({
    queryKey: ['playlists', businessId],
    queryFn: () => fetchPlaylists(businessId),
    enabled: Boolean(businessId)
  })

  // Live Supabase Postgres Changes listener for online/offline badges
  useEffect(() => {
    if (!businessId) return
    const channel = supabase
      .channel(`displays:${businessId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'display_devices', filter: `business_id=eq.${businessId}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['displays', businessId] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [businessId, queryClient])

  const registerMutation = useMutation({
    mutationFn: () =>
      registerDisplay(businessId, userId, {
        name,
        location,
        orientation,
        audioMode,
        volumePercent: 80,
        activePlaylistId: defaultPlaylistId || null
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
    mutationFn: (id: string) => regeneratePairingCode(businessId, id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setPairingResult(res)
    }
  })

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string
      deviceCode: string
      name: string
      location?: string | null
      orientation: DisplayOrientation
      audioMode: AudioMode
      volumePercent: number
      activePlaylistId?: string | null
    }) => updateDisplay(businessId, userId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setEditTarget(null)
    }
  })

  const commandMutation = useMutation({
    mutationFn: ({ display, command, volumePercent }: { display: DisplayDevice; command: string; volumePercent?: number }) =>
      sendDisplayCommand(businessId, userId, display, command, volumePercent),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
    }
  })

  const deleteMutation = useMutation({
    mutationFn: (target: DisplayDevice) => deleteDisplay(businessId, userId, target),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['displays'] })
      setDeleteTarget(null)
    }
  })

  const launchInBrowser = async (id: string) => {
    const popup = window.open('about:blank', '_blank')
    try {
      const res = await regeneratePairingCode(businessId, id)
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

  const openRegisterModal = () => {
    if (!defaultPlaylistId && playlists && playlists.length > 0) {
      setDefaultPlaylistId(playlists[0].id)
    }
    setRegisterOpen(true)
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
        <Button onClick={openRegisterModal}>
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
          description="Register a browser, iPad, or store screen, then click Launch Screen to start your ad wall immediately."
          action={<Button onClick={openRegisterModal}>Register First Screen</Button>}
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
                      {d.status === 'PendingPairing' ? 'Waiting to Connect' : d.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {d.location || 'Unspecified location'} • {d.orientation} • Code:{' '}
                    <span className="font-mono text-gold-300">{d.deviceCode}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1">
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
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Assigned Playlist:</span>
                  {d.activePlaylistName ? (
                    <span className="font-medium text-white">{d.activePlaylistName}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditTarget(d)}
                      className="font-medium text-gold-300 underline hover:text-gold-200"
                    >
                      Assign a playlist
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span className="text-slate-500">Audio:</span>
                  <span>{d.audioMode === 'Muted' ? 'Muted' : `Enabled (${d.volumePercent}%)`}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ display: d, command: 'previous' })}>
                    <SkipBack className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ display: d, command: 'play' })}>
                    <Play className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ display: d, command: 'pause' })}>
                    <Pause className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ display: d, command: 'next' })}>
                    <SkipForward className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      commandMutation.mutate({
                        display: d,
                        command: d.audioMode === 'Muted' ? 'unmute' : 'mute'
                      })
                    }
                  >
                    {d.audioMode === 'Muted' ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => commandMutation.mutate({ display: d, command: 'reload' })}>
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
              placeholder="Counter iPad"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Location</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Front Desk"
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
            <Button type="submit" disabled={registerMutation.isPending}>
              {registerMutation.isPending ? 'Saving...' : 'Save & Connect Screen'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(pairingResult)}
        title="Launch or Pair Your Screen"
        onClose={() => {
          setCopiedLink(false)
          setPairingResult(null)
        }}
      >
        {pairingResult && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-gold-400/25 bg-amethyst-950/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-gold-300">
                Option 1 • Instant Auto-Connect (Recommended)
              </p>
              <p className="mt-1 text-xs text-slate-300">
                Opens your ad wall right now with zero typing, or copy the link to open directly on your store iPad/TV browser:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`${pairingResult.displayRoutePath}#pair=${pairingResult.oneTimePairingCode}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gold-metallic px-4 py-2.5 text-xs font-bold text-[#150724]"
                >
                  Open Screen Now →
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const fullUrl = `${window.location.origin}${pairingResult.displayRoutePath}#pair=${pairingResult.oneTimePairingCode}`
                    await navigator.clipboard?.writeText(fullUrl).catch(() => {})
                    setCopiedLink(true)
                    setTimeout(() => setCopiedLink(false), 2500)
                  }}
                >
                  {copiedLink ? 'Copied!' : 'Copy Screen Link'}
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-gold-400/25 bg-gradient-to-br from-amethyst-900/40 via-slate-950/80 to-gold-950/20 p-4 text-center">
              <p className="text-xs uppercase tracking-wider text-gold-300">
                Option 2 • Manual 8-Character Pairing Code (15 min)
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Only needed if you type <span className="font-mono text-slate-200">{pairingResult.displayRoutePath}</span> manually on another screen:
              </p>
              <p className="mt-2 font-mono text-3xl font-bold tracking-[0.25em] text-white">
                {pairingResult.oneTimePairingCode}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-400">
              <p className="font-semibold text-slate-200">Laptop / Tablet Sound Tip</p>
              <p className="mt-1">
                On Chrome/Edge laptops, set Site Settings → <strong>Sound = Allow</strong> for zero-click auto-sound. On old iPads, use Safari → <strong>Add to Home Screen</strong> + <strong>Auto-Lock = Never</strong>.
              </p>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editTarget)} title="Configure Display" onClose={() => setEditTarget(null)}>
        {editTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updateMutation.mutate({
                id: editTarget.id,
                deviceCode: editTarget.deviceCode,
                name: editTarget.name,
                location: editTarget.location,
                orientation: editTarget.orientation,
                audioMode: editTarget.audioMode,
                volumePercent: editTarget.volumePercent,
                activePlaylistId: editTarget.activePlaylistId ?? null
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
                value={editTarget.activePlaylistId ?? ''}
                onChange={(e) => setEditTarget({ ...editTarget, activePlaylistId: e.target.value || null })}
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
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  )
}
