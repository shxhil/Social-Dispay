import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Maximize2,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff
} from 'lucide-react'
import { API_BASE_URL, deviceApiRequest } from '../../lib/apiClient'
import { createDisplayHubConnection } from '../../lib/signalrClient'
import type { PairDisplayResponse, PlaybackItemManifest, PlaybackManifest } from '../../types/api'

const tokenStorageKey = (code: string) => `sd_device_token_${code.toUpperCase()}`
const manifestCacheKey = (code: string) => `sd_manifest_cache_${code.toUpperCase()}`
const SILENT_PROBE_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

function getInstagramEmbedUrl(permalink?: string | null): string | null {
  if (!permalink) return null
  const trimmed = permalink.replace(/\/+$/, '')
  return `${trimmed}/embed/`
}

export function DisplayPlayerPage() {
  const { deviceCode = '' } = useParams<{ deviceCode: string }>()
  const normalizedCode = deviceCode.toUpperCase()

  const [deviceToken, setDeviceToken] = useState<string | null>(() =>
    normalizedCode ? localStorage.getItem(tokenStorageKey(normalizedCode)) : null
  )
  const [pairingCode, setPairingCode] = useState('')
  const [pairError, setPairError] = useState<string | null>(null)
  const [pairingBusy, setPairingBusy] = useState(false)

  const [manifest, setManifest] = useState<PlaybackManifest | null>(() => {
    if (!normalizedCode) return null
    try {
      const cached = localStorage.getItem(manifestCacheKey(normalizedCode))
      return cached ? (JSON.parse(cached) as PlaybackManifest) : null
    } catch {
      return null
    }
  })

  const [activated, setActivated] = useState(false)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(true)
  const [volume, setVolume] = useState(80)
  const [activeIndex, setActiveIndex] = useState(0)
  const [transitionKey, setTransitionKey] = useState(0)
  const [signalrConnected, setSignalrConnected] = useState(false)
  const [manifestError, setManifestError] = useState<string | null>(null)
  const [hudVisible, setHudVisible] = useState(false)

  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const playedDeltaRef = useRef(0)
  const errorDeltaRef = useRef(0)
  const consecutiveErrorsRef = useRef(0)
  const hudTimerRef = useRef<number | null>(null)

  const items = useMemo(() => manifest?.items ?? [], [manifest])
  const currentItem: PlaybackItemManifest | null =
    items.length > 0 ? items[activeIndex % items.length] : null
  const nextItem: PlaybackItemManifest | null =
    items.length > 1 ? items[(activeIndex + 1) % items.length] : null

  const fetchManifest = useCallback(async () => {
    if (!deviceToken || !normalizedCode) return
    try {
      const next = await deviceApiRequest<PlaybackManifest>(
        `/api/displays/${encodeURIComponent(normalizedCode)}/manifest`,
        deviceToken
      )
      setManifest(next)
      setManifestError(null)
      localStorage.setItem(manifestCacheKey(normalizedCode), JSON.stringify(next))

      if (!activated) {
        setMuted(next.audioMode === 'Muted')
        setVolume(next.volumePercent)
      }
      setActiveIndex((prev) => (next.items.length > 0 ? prev % next.items.length : 0))
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401 || status === 403) {
        localStorage.removeItem(tokenStorageKey(normalizedCode))
        setDeviceToken(null)
        setActivated(false)
      } else {
        setManifestError('Offline mode: continuing with cached playlist')
      }
    }
  }, [deviceToken, normalizedCode, activated])

  useEffect(() => {
    void fetchManifest()
  }, [fetchManifest])

  // Automatically bypass "Start Display" gate when browser policy permits (e.g. Site Sound = Allow, --autoplay-policy=no-user-gesture-required, or Muted mode)
  useEffect(() => {
    if (!deviceToken || !manifest || activated) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('autostart') === '0') return

    let cancelled = false

    const tryAutoStart = async () => {
      if (manifest.audioMode === 'Muted') {
        if (!cancelled) {
          setMuted(true)
          setVolume(manifest.volumePercent)
          setActivated(true)
        }
        return
      }

      try {
        const probe = new Audio(SILENT_PROBE_WAV)
        probe.volume = 0.01
        await probe.play()
        probe.pause()

        if (!cancelled) {
          setMuted(false)
          setVolume(manifest.volumePercent)
          setActivated(true)
          try {
            const nav = navigator as Navigator & { wakeLock?: { request: (type: string) => Promise<unknown> } }
            await nav.wakeLock?.request('screen')
          } catch {
            // Wake Lock optional
          }
        }
      } catch {
        // Browser blocked unmuted autoplay without user gesture; keep "Start Display" button visible
      }
    }

    void tryAutoStart()
    return () => {
      cancelled = true
    }
  }, [deviceToken, manifest, activated])

  // SignalR real-time synchronization & auto-reconnect
  useEffect(() => {
    if (!deviceToken) return
    let cancelled = false

    const connection = createDisplayHubConnection(() => deviceToken)
    connection.on('PlaylistUpdated', () => {
      void fetchManifest()
    })
    connection.on('RemoteCommand', (data: { command: string; payload?: { volumePercent?: number } }) => {
      const cmd = data.command?.toLowerCase()
      if (cmd === 'play') setPaused(false)
      if (cmd === 'pause') setPaused(true)
      if (cmd === 'next') {
        setActiveIndex((i) => (items.length > 0 ? (i + 1) % items.length : 0))
        setTransitionKey((k) => k + 1)
      }
      if (cmd === 'previous') {
        setActiveIndex((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0))
        setTransitionKey((k) => k + 1)
      }
      if (cmd === 'mute') setMuted(true)
      if (cmd === 'unmute') setMuted(false)
      if (cmd === 'set_volume' && typeof data.payload?.volumePercent === 'number') {
        setVolume(data.payload.volumePercent)
      }
      if (cmd === 'reload') {
        void fetchManifest()
      }
    })
    connection.onreconnected(() => {
      setSignalrConnected(true)
      void fetchManifest()
    })
    connection.onreconnecting(() => setSignalrConnected(false))
    connection.onclose(() => setSignalrConnected(false))

    const startTimer = window.setTimeout(() => {
      if (!cancelled) {
        connection
          .start()
          .then(() => {
            if (!cancelled) setSignalrConnected(true)
          })
          .catch(() => {
            if (!cancelled) setSignalrConnected(false)
          })
      }
    }, 50)

    return () => {
      cancelled = true
      window.clearTimeout(startTimer)
      if (connection.state !== 'Disconnected') {
        void connection.stop()
      }
    }
  }, [deviceToken, fetchManifest, items.length])

  // Heartbeat & telemetry sync every 45s (and periodic manifest check fallback)
  useEffect(() => {
    if (!deviceToken || !normalizedCode) return

    const sendTelemetry = async () => {
      try {
        const itemsPlayedDelta = playedDeltaRef.current
        const errorDelta = errorDeltaRef.current
        playedDeltaRef.current = 0
        errorDeltaRef.current = 0

        await deviceApiRequest<void>(
          `/api/displays/${encodeURIComponent(normalizedCode)}/telemetry`,
          deviceToken,
          {
            method: 'POST',
            body: JSON.stringify({
              playlistId: manifest?.activePlaylistId ?? null,
              itemsPlayedDelta,
              errorDelta,
              lastErrorMessage: null
            })
          }
        )
      } catch {
        // Keep playing locally if backend sleeps or network drops
      }
    }

    void sendTelemetry()
    const telemetryTimer = window.setInterval(() => void sendTelemetry(), 45_000)
    const manifestPollTimer = window.setInterval(() => void fetchManifest(), 120_000)

    return () => {
      window.clearInterval(telemetryTimer)
      window.clearInterval(manifestPollTimer)
    }
  }, [deviceToken, normalizedCode, manifest?.activePlaylistId, fetchManifest])

  const advanceNext = useCallback(() => {
    if (items.length === 0) return
    playedDeltaRef.current += 1
    consecutiveErrorsRef.current = 0
    if (items.length === 1 && manifest?.loopEnabled) {
      if (videoRef.current) {
        videoRef.current.currentTime = 0
        void videoRef.current.play().catch(() => {})
      }
      setTransitionKey((k) => k + 1)
      return
    }
    setActiveIndex((prev) => {
      const next = prev + 1
      if (next >= items.length && !manifest?.loopEnabled) {
        setPaused(true)
        return prev
      }
      return next % items.length
    })
    setTransitionKey((k) => k + 1)
  }, [items.length, manifest?.loopEnabled])

  // Duration timer for images, embeds, and video safety fallback
  useEffect(() => {
    if (!activated || paused || !currentItem) return

    if (currentItem.mediaType === 'Video') {
      // Safety ceiling in case video metadata fails to fire onended
      const maxMs = Math.max(currentItem.durationSeconds, 120) * 1000
      const guard = window.setTimeout(advanceNext, maxMs)
      return () => window.clearTimeout(guard)
    }

    const ms = Math.max(currentItem.durationSeconds, 3) * 1000
    const timer = window.setTimeout(advanceNext, ms)
    return () => window.clearTimeout(timer)
  }, [activated, paused, currentItem, transitionKey, advanceNext])

  // Apply volume, mute, and persistent <video> source cleanly (preserving iOS/iPadOS gesture unlock across Reels)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const isVideoItem = activated && currentItem?.mediaType === 'Video' && Boolean(currentItem.mediaUrl)
    if (!isVideoItem) {
      video.pause()
      return
    }

    const targetUrl = currentItem!.mediaUrl!
    if (video.getAttribute('data-active-src') !== targetUrl) {
      video.setAttribute('data-active-src', targetUrl)
      video.src = targetUrl
      video.load()
    } else if (items.length === 1) {
      video.currentTime = 0
    }

    video.muted = muted
    video.volume = Math.max(0, Math.min(1, volume / 100))

    if (!paused) {
      void video.play().catch(() => {
        // If browser restricts unmuted playback, fallback to muted playback rather than stalling
        video.muted = true
        void video.play().catch(() => {})
      })
    } else {
      video.pause()
    }
  }, [activated, paused, muted, volume, currentItem, items.length, transitionKey])

  const handleActivateDisplay = async () => {
    const shouldMute = manifest?.audioMode === 'Muted'
    setMuted(shouldMute)
    if (manifest) {
      setVolume(manifest.volumePercent)
    }

    // Unlock the persistent <video> DOM node synchronously inside the user tap (critical for old iPads & iOS Safari)
    const video = videoRef.current
    if (video) {
      try {
        video.muted = shouldMute
        video.volume = Math.max(0, Math.min(1, (manifest?.volumePercent ?? 80) / 100))
        if (currentItem?.mediaType === 'Video' && currentItem.mediaUrl) {
          video.setAttribute('data-active-src', currentItem.mediaUrl)
          video.src = currentItem.mediaUrl
        } else {
          video.src = SILENT_PROBE_WAV
        }
        await video.play()
        if (currentItem?.mediaType !== 'Video') {
          video.pause()
          video.removeAttribute('src')
          video.removeAttribute('data-active-src')
        }
      } catch {
        // Proceed even if silent unlock failed
      }
    }

    setActivated(true)

    try {
      if (containerRef.current && document.fullscreenEnabled && !document.fullscreenElement) {
        await containerRef.current.requestFullscreen()
      }
    } catch {
      // Fullscreen is unavailable on iPhone/older iPads; Add to Home Screen provides standalone fullscreen
    }

    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: string) => Promise<unknown> } }
      await nav.wakeLock?.request('screen')
    } catch {
      // Older iPads (< iPadOS 16.4) rely on Display & Brightness -> Auto-Lock: Never
    }
  }

  const pairWithCode = useCallback(
    async (rawCode: string) => {
      setPairError(null)
      setPairingBusy(true)
      try {
        const res = await fetch(`${API_BASE_URL}/api/displays/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceCode: normalizedCode,
            pairingCode: rawCode.trim().toUpperCase()
          })
        })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error(body.detail || 'Pairing failed. Verify the pairing code.')
        }
        const paired = (await res.json()) as PairDisplayResponse
        localStorage.setItem(tokenStorageKey(normalizedCode), paired.deviceToken)
        setDeviceToken(paired.deviceToken)
      } catch (err) {
        setPairError((err as Error).message)
      } finally {
        setPairingBusy(false)
      }
    },
    [normalizedCode]
  )

  useEffect(() => {
    if (deviceToken || !normalizedCode) return
    const hash = window.location.hash
    const match = /^#pair=([A-Za-z0-9]+)/.exec(hash)
    if (!match) return

    const autoCode = match[1]
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    void pairWithCode(autoCode)
  }, [deviceToken, normalizedCode, pairWithCode])

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await pairWithCode(pairingCode)
  }

  const handleMediaError = () => {
    errorDeltaRef.current += 1
    consecutiveErrorsRef.current += 1
    if (consecutiveErrorsRef.current >= Math.max(items.length, 1)) {
      return
    }
    advanceNext()
  }

  const revealHud = () => {
    setHudVisible(true)
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current)
    hudTimerRef.current = window.setTimeout(() => setHudVisible(false), 3500)
  }

  // 1. Pairing Screen
  if (!deviceToken) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Monitor className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Pair Display Screen</h1>
              <p className="text-xs text-slate-400">Device Code: <span className="font-mono text-indigo-400">{normalizedCode}</span></p>
            </div>
          </div>

          <form onSubmit={handlePairSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-400">
                8-Character Pairing Code
              </label>
              <input
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                placeholder="e.g. A7K2M9QP"
                required
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-lg tracking-widest text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {pairError && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {pairError}
              </p>
            )}

            <button
              type="submit"
              disabled={pairingBusy}
              className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {pairingBusy ? 'Connecting Display...' : 'Connect Screen'}
            </button>
          </form>

          <p className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-400">
            Need a pairing code? Open{' '}
            <a href="/app/displays" className="font-medium text-indigo-400 hover:text-indigo-300">
              Dashboard → Displays
            </a>{' '}
            and click <strong>New Pairing Code</strong> (or <strong>Register Display</strong> to create a new browser/iPad screen).
          </p>
        </div>
      </div>
    )
  }

  const persistentVideoElement = (
    <video
      ref={videoRef}
      playsInline
      preload="auto"
      muted={muted}
      onEnded={advanceNext}
      onError={() => {
        if (activated && currentItem?.mediaType === 'Video') {
          handleMediaError()
        }
      }}
      className={
        activated && currentItem?.mediaType === 'Video' && currentItem.mediaUrl
          ? `relative z-10 h-full w-full object-contain ${
              manifest?.transitionEffect === 'Slide'
                ? 'animate-sd-slide'
                : manifest?.transitionEffect === 'Fade'
                  ? 'animate-sd-fade'
                  : ''
            }`
          : 'hidden'
      }
    />
  )

  // 2. "Start Display" Activation Screen (Required by browser sound & fullscreen policies)
  if (!activated) {
    return (
      <div
        ref={containerRef}
        className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-slate-950 p-6 text-center"
      >
        {persistentVideoElement}
        <div
          className="pointer-events-none absolute inset-0 opacity-25 blur-3xl"
          style={{
            background: `radial-gradient(circle at 50% 40%, ${manifest?.primaryColor ?? '#6366F1'}, transparent 65%)`
          }}
        />
        <div className="relative z-10 max-w-lg rounded-3xl border border-slate-800/90 bg-slate-900/85 p-8 shadow-2xl backdrop-blur-xl sm:p-10">
          {manifest?.businessLogoUrl && (
            <img
              src={manifest.businessLogoUrl}
              alt={manifest.businessName}
              className="mx-auto mb-5 h-14 w-auto rounded-lg object-contain"
            />
          )}
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            {manifest?.orientation ?? 'Landscape'} Screen Ready
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">
            {manifest?.displayName ?? normalizedCode}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {manifest
              ? `${manifest.businessName} • ${manifest.items.length} item(s) queued`
              : 'Loading playlist manifest...'}
          </p>
          <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
            Tap once to unlock continuous video sound ({manifest?.audioMode === 'Muted' ? 'Configured: Muted' : `Audio at ${manifest?.volumePercent ?? 80}%`}). On iPad/mobile, use <strong>Add to Home Screen</strong> for full-screen without browser bars.
          </p>
          <button
            onClick={() => void handleActivateDisplay()}
            className="mt-7 inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-indigo-600 px-8 py-4 text-base font-semibold text-white shadow-lg shadow-indigo-950/60 transition hover:bg-indigo-500"
          >
            <Play className="h-5 w-5 fill-current" />
            Start Display
          </button>
        </div>
      </div>
    )
  }

  const transitionClass =
    manifest?.transitionEffect === 'Slide'
      ? 'animate-sd-slide'
      : manifest?.transitionEffect === 'Fade'
        ? 'animate-sd-fade'
        : ''

  return (
    <div
      ref={containerRef}
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      onClick={revealHud}
      className="relative h-[100dvh] w-screen overflow-hidden bg-black select-none"
    >
      {/* Persistent video node stays mounted across transitions so iOS/iPadOS keeps audio unlocked */}
      {persistentVideoElement}

      {/* Active Slide / Ad Wall Renderer (Images & Embeds + Corner Badge) */}
      {currentItem ? (
        <div
          key={`${currentItem.playlistItemId}-${transitionKey}`}
          className={
            currentItem.mediaType === 'Video'
              ? 'pointer-events-none absolute inset-0 z-20 h-full w-full'
              : `relative h-full w-full ${transitionClass}`
          }
        >
          {/* Ambient blurred backdrop so 9:16 Reels look like an intentional ad wall on 16:9 TVs */}
          {currentItem.mediaType === 'Image' && currentItem.mediaUrl && (
            <>
              <img
                src={currentItem.mediaUrl}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-3xl"
              />
              <img
                src={currentItem.mediaUrl}
                alt={currentItem.title}
                onError={handleMediaError}
                className="relative z-10 h-full w-full object-contain"
              />
            </>
          )}

          {currentItem.mediaType === 'Embed' && (
            <div className="relative z-10 flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-8">
              {getInstagramEmbedUrl(currentItem.permalink ?? currentItem.mediaUrl) ? (
                <iframe
                  src={getInstagramEmbedUrl(currentItem.permalink ?? currentItem.mediaUrl)!}
                  title={currentItem.title}
                  className="h-[88vh] w-full max-w-[440px] rounded-2xl border border-slate-700/80 bg-white shadow-2xl"
                  allow="autoplay; encrypted-media"
                />
              ) : (
                <div className="text-center text-slate-300">
                  <p className="text-xl font-semibold">{currentItem.title}</p>
                </div>
              )}
            </div>
          )}

          {/* Subtle Commercial Watermark Corner */}
          <div className="pointer-events-none absolute bottom-5 left-6 z-20 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/45 px-4 py-2 backdrop-blur-md">
            {manifest?.businessLogoUrl && (
              <img src={manifest.businessLogoUrl} alt="" className="h-7 w-7 rounded-md object-contain" />
            )}
            <div className="text-left">
              <p className="text-xs font-semibold tracking-wide text-white/95">{manifest?.businessName}</p>
              <p className="text-[11px] text-white/65">{currentItem.title}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-8 text-center">
          {manifest?.businessLogoUrl && (
            <img src={manifest.businessLogoUrl} alt="" className="mb-4 h-16 w-auto object-contain" />
          )}
          <h2 className="text-2xl font-bold text-white">{manifest?.businessName ?? 'Social Display'}</h2>
          <p className="mt-2 text-sm text-slate-400">
            No active media items in the assigned playlist yet. Add media from your dashboard to start playing.
          </p>
        </div>
      )}

      {/* Hidden Dual-Buffer Preloader for Next Item */}
      {nextItem?.mediaUrl && nextItem.mediaType === 'Image' && (
        <link rel="preload" as="image" href={nextItem.mediaUrl} />
      )}
      {nextItem?.mediaUrl && nextItem.mediaType === 'Video' && (
        <video src={nextItem.mediaUrl} preload="auto" muted className="hidden" aria-hidden="true" />
      )}

      {/* Discreet Floating HUD (Auto-hides after 3.5s) */}
      <div
        className={`absolute right-5 top-5 z-30 flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 backdrop-blur-md transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <span className="flex items-center gap-1.5 px-2">
          {signalrConnected ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          )}
          {manifestError ? 'Cached' : 'Live'}
        </span>
        <button onClick={() => setPaused((p) => !p)} className="rounded-lg p-1.5 hover:bg-white/10" title="Play/Pause">
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </button>
        <button onClick={() => setMuted((m) => !m)} className="rounded-lg p-1.5 hover:bg-white/10" title="Mute/Unmute">
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button onClick={() => void fetchManifest()} className="rounded-lg p-1.5 hover:bg-white/10" title="Sync Manifest">
          <RefreshCw className="h-4 w-4" />
        </button>
        <button
          onClick={() => void containerRef.current?.requestFullscreen?.()}
          className="rounded-lg p-1.5 hover:bg-white/10"
          title="Fullscreen"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
