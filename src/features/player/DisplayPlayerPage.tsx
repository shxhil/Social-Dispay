import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  CheckCircle2,
  Download,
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
import {
  collectCacheableUrls,
  readPendingTelemetry,
  requestPersistentDeviceStorage,
  revokeObjectUrlMap,
  saveLastPairedDisplayCode,
  syncManifestMediaVault,
  writePendingTelemetry,
  type OfflineSyncState
} from '../../lib/offlineMediaCache'
import {
  fetchPlaybackManifest,
  pairDisplayDevice,
  recordDisplayTelemetry
} from '../../lib/socialDisplayService'
import { supabase } from '../../lib/supabase'
import { resolveVideoPlaybackBehavior } from '../../lib/validation'
import type { PlaybackItemManifest, PlaybackManifest } from '../../types/api'

const tokenStorageKey = (code: string) => `sd_device_token_${code.toUpperCase()}`
const manifestCacheKey = (code: string) => `sd_manifest_cache_${code.toUpperCase()}`
const SILENT_PROBE_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

function getInstagramEmbedUrl(permalink?: string | null): string | null {
  if (!permalink) return null
  const trimmed = permalink.replace(/\/+$/, '')
  return `${trimmed}/embed/`
}

const TRANSITION_DURATION_MS = 620
const TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function animateTransitionElement(
  el: HTMLElement | null,
  effect: string | undefined,
  role: 'in' | 'out',
  direction: 'up' | 'down'
): void {
  if (!el || typeof el.animate !== 'function' || effect === 'Cut') return
  el.getAnimations?.().forEach((anim) => anim.cancel())

  if (effect === 'Scroll') {
    const keyframes =
      role === 'in'
        ? [
            { transform: direction === 'up' ? 'translate3d(0, 100%, 0)' : 'translate3d(0, -100%, 0)' },
            { transform: 'translate3d(0, 0, 0)' }
          ]
        : [
            { transform: 'translate3d(0, 0, 0)' },
            { transform: direction === 'up' ? 'translate3d(0, -100%, 0)' : 'translate3d(0, 100%, 0)' }
          ]
    el.animate(keyframes, {
      duration: TRANSITION_DURATION_MS,
      easing: TRANSITION_EASING,
      fill: role === 'out' ? 'forwards' : 'none'
    })
    return
  }

  if (effect === 'Slide') {
    const keyframes =
      role === 'in'
        ? [
            { opacity: 0, transform: 'translate3d(4%, 0, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' }
          ]
        : [
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
            { opacity: 0, transform: 'translate3d(-4%, 0, 0)' }
          ]
    el.animate(keyframes, {
      duration: TRANSITION_DURATION_MS,
      easing: TRANSITION_EASING,
      fill: role === 'out' ? 'forwards' : 'none'
    })
    return
  }

  // Fade (default)
  const keyframes =
    role === 'in'
      ? [
          { opacity: 0, transform: 'scale(1.015)' },
          { opacity: 1, transform: 'scale(1)' }
        ]
      : [{ opacity: 1 }, { opacity: 0 }]
  el.animate(keyframes, {
    duration: TRANSITION_DURATION_MS,
    easing: TRANSITION_EASING,
    fill: role === 'out' ? 'forwards' : 'none'
  })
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
  const [realtimeConnected, setRealtimeConnected] = useState(false)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )
  const [manifestError, setManifestError] = useState<string | null>(null)
  const [hudVisible, setHudVisible] = useState(false)
  const [naturalVideoDuration, setNaturalVideoDuration] = useState<number | null>(null)
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0)
  const [scrollDirection, setScrollDirection] = useState<'up' | 'down'>('up')
  const [outgoingSlide, setOutgoingSlide] = useState<{
    item: PlaybackItemManifest
    slot: 0 | 1
    direction: 'up' | 'down'
    key: number
  } | null>(null)
  const [localBlobUrls, setLocalBlobUrls] = useState<Record<string, string>>({})
  const [syncState, setSyncState] = useState<OfflineSyncState>({
    totalCount: 0,
    cachedCount: 0,
    failedCount: 0,
    syncing: false
  })
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isStandaloneApp, setIsStandaloneApp] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    const nav = navigator as Navigator & { standalone?: boolean }
    return (
      Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
      Boolean(nav.standalone)
    )
  })

  const containerRef = useRef<HTMLDivElement>(null)
  const videoSlotRefs = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([null, null])
  const blobUrlMapRef = useRef<Map<string, string>>(new Map())
  const flushTelemetryRef = useRef<() => Promise<void>>(async () => {})
  const lastPlayedKeyRef = useRef<string>('')
  const lastAnimatedKeyRef = useRef<number>(0)
  const outgoingSlideRef = useRef<{
    item: PlaybackItemManifest
    slot: 0 | 1
    direction: 'up' | 'down'
    key: number
  } | null>(null)
  outgoingSlideRef.current = outgoingSlide
  const slotElapsedMsRef = useRef(0)
  const playStartedAtRef = useRef<number | null>(null)
  const timerSlotKeyRef = useRef<string>('')
  const playedDeltaRef = useRef(0)
  const errorDeltaRef = useRef(0)
  const consecutiveErrorsRef = useRef(0)
  const hudTimerRef = useRef<number | null>(null)
  const outgoingTimerRef = useRef<number | null>(null)

  const items = useMemo(() => manifest?.items ?? [], [manifest])
  const currentItem: PlaybackItemManifest | null =
    items.length > 0 ? items[activeIndex % items.length] : null
  const nextItem: PlaybackItemManifest | null =
    items.length > 1 ? items[(activeIndex + 1) % items.length] : null

  const resolveMediaUrl = useCallback(
    (remoteUrl?: string | null): string | undefined => {
      if (!remoteUrl) return undefined
      return localBlobUrls[remoteUrl] ?? remoteUrl
    },
    [localBlobUrls]
  )

  const cacheableUrls = useMemo(() => collectCacheableUrls(manifest), [manifest])
  const cacheableKey = cacheableUrls.join('|')

  useEffect(() => {
    if (!normalizedCode) return
    const pending = readPendingTelemetry(normalizedCode)
    playedDeltaRef.current = pending.played
    errorDeltaRef.current = pending.errors
  }, [normalizedCode])

  useEffect(() => {
    if (deviceToken && normalizedCode) {
      saveLastPairedDisplayCode(normalizedCode)
    }
  }, [deviceToken, normalizedCode])

  const fetchManifest = useCallback(async () => {
    if (!deviceToken || !normalizedCode) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setManifestError('Offline mode: continuing with local playlist')
      return
    }
    try {
      const next = await fetchPlaybackManifest(normalizedCode, deviceToken)
      setManifest(next)
      setManifestError(null)
      localStorage.setItem(manifestCacheKey(normalizedCode), JSON.stringify(next))

      if (!activated) {
        setMuted(next.audioMode === 'Muted')
        setVolume(next.volumePercent)
      }
      setActiveIndex((prev) => (next.items.length > 0 ? prev % next.items.length : 0))
    } catch (err) {
      const msg = ((err as Error).message || '').toLowerCase()
      if (msg.includes('unauthorized') || msg.includes('not found')) {
        localStorage.removeItem(tokenStorageKey(normalizedCode))
        setDeviceToken(null)
        setActivated(false)
      } else {
        setManifestError('Offline mode: continuing with local playlist')
      }
    }
  }, [deviceToken, normalizedCode, activated])

  useEffect(() => {
    void fetchManifest()
  }, [fetchManifest])

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      void fetchManifest()
      void flushTelemetryRef.current()
    }
    const handleOffline = () => {
      setIsOnline(false)
      setManifestError('Offline mode: continuing with local playlist')
    }
    const handleInstallPrompt = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    const handleAppInstalled = () => {
      setInstallPrompt(null)
      setIsStandaloneApp(true)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [fetchManifest])

  useEffect(() => {
    if (!deviceToken || cacheableUrls.length === 0) {
      setSyncState({ totalCount: 0, cachedCount: 0, failedCount: 0, syncing: false })
      return
    }

    const controller = new AbortController()
    void syncManifestMediaVault(cacheableUrls, {
      existingObjectUrls: blobUrlMapRef.current,
      signal: controller.signal,
      onProgress: (progress) => {
        if (!controller.signal.aborted) {
          setSyncState(progress)
        }
      },
      onEntryReady: (remoteUrl, objectUrl) => {
        if (controller.signal.aborted) return
        blobUrlMapRef.current.set(remoteUrl, objectUrl)
        setLocalBlobUrls((prev) =>
          prev[remoteUrl] === objectUrl ? prev : { ...prev, [remoteUrl]: objectUrl }
        )
      }
    }).then((result) => {
      if (result.aborted) return
      blobUrlMapRef.current = result.objectUrls
      setLocalBlobUrls(Object.fromEntries(result.objectUrls.entries()))
    })

    return () => {
      controller.abort()
    }
  }, [deviceToken, cacheableKey, isOnline, cacheableUrls])

  useEffect(() => {
    return () => {
      revokeObjectUrlMap(blobUrlMapRef.current)
    }
  }, [])

  // Auto-probe audio policy on load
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
        // Browser requires click; keep Start Display button visible
      }
    }

    void tryAutoStart()
    return () => {
      cancelled = true
    }
  }, [deviceToken, manifest, activated])

  // Supabase Realtime channel for instant playlist sync & remote commands
  const stepPlaylistRef = useRef<(delta: 1 | -1, countAsPlay?: boolean) => void>(() => {})

  useEffect(() => {
    if (!deviceToken || !normalizedCode) return

    const channel = supabase
      .channel(`display:${normalizedCode}`)
      .on('broadcast', { event: 'PlaylistUpdated' }, () => {
        void fetchManifest()
      })
      .on('broadcast', { event: 'RemoteCommand' }, ({ payload }) => {
        const data = (payload ?? {}) as { command?: string; payload?: { volumePercent?: number } }
        const cmd = data.command?.toLowerCase()
        if (cmd === 'play') setPaused(false)
        if (cmd === 'pause') setPaused(true)
        if (cmd === 'next') stepPlaylistRef.current(1, false)
        if (cmd === 'previous') stepPlaylistRef.current(-1, false)
        if (cmd === 'mute') setMuted(true)
        if (cmd === 'unmute') setMuted(false)
        if (cmd === 'set_volume' && typeof data.payload?.volumePercent === 'number') {
          setVolume(data.payload.volumePercent)
        }
        if (cmd === 'reload') {
          void fetchManifest()
        }
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED')
      })

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [deviceToken, normalizedCode, fetchManifest])

  // Heartbeat & telemetry every 45s + manifest poll fallback every 60s
  useEffect(() => {
    if (!deviceToken || !normalizedCode) return

    const sendTelemetry = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      const itemsDelta = playedDeltaRef.current
      const errorsDelta = errorDeltaRef.current
      playedDeltaRef.current = 0
      errorDeltaRef.current = 0
      try {
        await recordDisplayTelemetry(
          normalizedCode,
          deviceToken,
          manifest?.activePlaylistId ?? null,
          itemsDelta,
          errorsDelta
        )
        writePendingTelemetry(normalizedCode, {
          played: playedDeltaRef.current,
          errors: errorDeltaRef.current
        })
      } catch {
        playedDeltaRef.current += itemsDelta
        errorDeltaRef.current += errorsDelta
        writePendingTelemetry(normalizedCode, {
          played: playedDeltaRef.current,
          errors: errorDeltaRef.current
        })
      }
    }

    flushTelemetryRef.current = sendTelemetry
    void sendTelemetry()
    const telemetryTimer = window.setInterval(() => void sendTelemetry(), 45_000)
    const manifestTimer = window.setInterval(() => void fetchManifest(), 60_000)

    return () => {
      flushTelemetryRef.current = async () => {}
      window.clearInterval(telemetryTimer)
      window.clearInterval(manifestTimer)
    }
  }, [deviceToken, normalizedCode, manifest?.activePlaylistId, fetchManifest])

  const stepPlaylist = useCallback(
    (delta: 1 | -1, countAsPlay = true) => {
      if (items.length === 0) return
      if (countAsPlay) {
        playedDeltaRef.current += 1
        consecutiveErrorsRef.current = 0
        writePendingTelemetry(normalizedCode, {
          played: playedDeltaRef.current,
          errors: errorDeltaRef.current
        })
      }

      const direction: 'up' | 'down' = delta > 0 ? 'up' : 'down'
      setScrollDirection(direction)

      if (items.length === 1) {
        if (delta > 0 && !manifest?.loopEnabled) {
          setPaused(true)
          return
        }
        const activeVideo = videoSlotRefs.current[activeSlot]
        if (activeVideo) {
          const singleRemote = currentItem?.mediaUrl
          const singleTarget = resolveMediaUrl(singleRemote) ?? singleRemote
          if (
            singleRemote &&
            singleTarget &&
            activeVideo.getAttribute('data-active-src') !== singleTarget
          ) {
            activeVideo.setAttribute('data-remote-src', singleRemote)
            activeVideo.setAttribute('data-active-src', singleTarget)
            activeVideo.src = singleTarget
            activeVideo.load()
          } else {
            activeVideo.currentTime = 0
          }
          void activeVideo.play().catch(() => {})
        }
        setTransitionKey((k) => k + 1)
        return
      }

      const rawNext = activeIndex + delta
      if (delta > 0 && rawNext >= items.length && !manifest?.loopEnabled) {
        setPaused(true)
        return
      }

      const targetIndex = ((rawNext % items.length) + items.length) % items.length
      const nextSlot: 0 | 1 = activeSlot === 0 ? 1 : 0

      if (currentItem && manifest?.transitionEffect !== 'Cut') {
        videoSlotRefs.current[activeSlot]?.pause()
        if (outgoingTimerRef.current) window.clearTimeout(outgoingTimerRef.current)
        setOutgoingSlide({
          item: currentItem,
          slot: activeSlot,
          direction,
          key: transitionKey
        })
        outgoingTimerRef.current = window.setTimeout(() => {
          setOutgoingSlide(null)
        }, TRANSITION_DURATION_MS + 40)
      }

      setActiveSlot(nextSlot)
      setActiveIndex(targetIndex)
      setTransitionKey((k) => k + 1)
    },
    [
      items.length,
      manifest?.loopEnabled,
      manifest?.transitionEffect,
      activeIndex,
      activeSlot,
      currentItem,
      transitionKey,
      normalizedCode,
      resolveMediaUrl
    ]
  )

  const advanceNext = useCallback(() => {
    stepPlaylist(1, true)
  }, [stepPlaylist])

  stepPlaylistRef.current = stepPlaylist

  useEffect(() => {
    return () => {
      if (outgoingTimerRef.current) window.clearTimeout(outgoingTimerRef.current)
    }
  }, [])

  // Duration & customization timer (natural video length by default, or exact cut-off / loop duration)
  const hasOfflinePlayableItems = useMemo(
    () => items.some((i) => i.mediaType !== 'Embed'),
    [items]
  )

  useEffect(() => {
    if (!activated || !currentItem) return

    const slotKey = `${currentItem.playlistItemId}-${transitionKey}`
    if (timerSlotKeyRef.current !== slotKey) {
      timerSlotKeyRef.current = slotKey
      slotElapsedMsRef.current = 0
      playStartedAtRef.current = null
    }

    if (paused) return

    playStartedAtRef.current = Date.now()

    if (currentItem.mediaType === 'Video') {
      const { mode, targetSeconds } = resolveVideoPlaybackBehavior(
        currentItem.durationSeconds,
        naturalVideoDuration
      )

      const remainingMs = Math.max(250, targetSeconds * 1000 - slotElapsedMsRef.current)
      const waitMs =
        mode === 'natural'
          ? Math.max(targetSeconds, Math.ceil(naturalVideoDuration ?? targetSeconds)) * 1000 + 8000
          : remainingMs

      const timer = window.setTimeout(advanceNext, waitMs)
      return () => {
        if (playStartedAtRef.current !== null) {
          slotElapsedMsRef.current += Date.now() - playStartedAtRef.current
          playStartedAtRef.current = null
        }
        window.clearTimeout(timer)
      }
    }

    const baseSeconds =
      !isOnline && currentItem.mediaType === 'Embed' && hasOfflinePlayableItems
        ? 3
        : Math.max(3, Math.round(currentItem.durationSeconds || 10))
    const ms = baseSeconds * 1000
    const remainingMs = Math.max(250, ms - slotElapsedMsRef.current)
    const timer = window.setTimeout(advanceNext, remainingMs)
    return () => {
      if (playStartedAtRef.current !== null) {
        slotElapsedMsRef.current += Date.now() - playStartedAtRef.current
        playStartedAtRef.current = null
      }
      window.clearTimeout(timer)
    }
  }, [
    activated,
    paused,
    currentItem,
    transitionKey,
    naturalVideoDuration,
    advanceNext,
    isOnline,
    hasOfflinePlayableItems
  ])

  // Persistent dual <video> slot controller (preserves gesture unlock & enables seamless scroll push)
  useEffect(() => {
    const video = videoSlotRefs.current[activeSlot]
    if (!video) return

    const isVideoItem = activated && currentItem?.mediaType === 'Video' && Boolean(currentItem.mediaUrl)
    if (!isVideoItem) {
      lastPlayedKeyRef.current = ''
      setNaturalVideoDuration(null)
      video.pause()
      return
    }

    const remoteUrl = currentItem!.mediaUrl!
    const targetUrl = resolveMediaUrl(remoteUrl) ?? remoteUrl
    const playKey = `${currentItem!.playlistItemId}-${transitionKey}`
    const isNewSlot = lastPlayedKeyRef.current !== playKey
    lastPlayedKeyRef.current = playKey

    if (video.getAttribute('data-remote-src') !== remoteUrl) {
      setNaturalVideoDuration(null)
      video.setAttribute('data-remote-src', remoteUrl)
      video.setAttribute('data-active-src', targetUrl)
      video.src = targetUrl
      video.load()
    } else if (isNewSlot) {
      if (video.getAttribute('data-active-src') !== targetUrl) {
        video.setAttribute('data-active-src', targetUrl)
        video.src = targetUrl
        video.load()
      }
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setNaturalVideoDuration(video.duration)
      }
      if (video.currentTime > 0.05) {
        video.currentTime = 0
      }
    }

    video.muted = muted
    video.volume = Math.max(0, Math.min(1, volume / 100))

    if (!paused) {
      void video.play().catch(() => {
        video.muted = true
        setMuted(true)
        void video.play().catch(() => {})
      })
    } else {
      video.pause()
    }
  }, [activated, paused, muted, volume, currentItem, transitionKey, activeSlot, resolveMediaUrl])

  // Preload upcoming video on inactive slot once transition settles
  useEffect(() => {
    if (!activated || outgoingSlide) return
    if (nextItem?.mediaType !== 'Video' || !nextItem.mediaUrl) return

    const preloadSlot: 0 | 1 = activeSlot === 0 ? 1 : 0
    const preloadVideo = videoSlotRefs.current[preloadSlot]
    if (!preloadVideo) return

    preloadVideo.getAnimations?.().forEach((anim) => anim.cancel())

    const preloadRemote = nextItem.mediaUrl
    const preloadTarget = resolveMediaUrl(preloadRemote) ?? preloadRemote

    if (preloadVideo.getAttribute('data-active-src') !== preloadTarget) {
      preloadVideo.pause()
      preloadVideo.muted = true
      preloadVideo.setAttribute('data-remote-src', preloadRemote)
      preloadVideo.setAttribute('data-active-src', preloadTarget)
      preloadVideo.src = preloadTarget
      preloadVideo.load()
    } else if (preloadVideo.currentTime > 0.05) {
      preloadVideo.pause()
      preloadVideo.currentTime = 0
    }
  }, [activated, activeSlot, nextItem, outgoingSlide, resolveMediaUrl])

  // Run Web Animations API transition strictly ONCE per transitionKey change
  useLayoutEffect(() => {
    if (!activated || transitionKey === 0) return
    if (lastAnimatedKeyRef.current === transitionKey) return
    lastAnimatedKeyRef.current = transitionKey

    const effect = manifest?.transitionEffect ?? 'Fade'
    const currentOutgoing = outgoingSlideRef.current

    if (currentItem?.mediaType === 'Video') {
      animateTransitionElement(videoSlotRefs.current[activeSlot], effect, 'in', scrollDirection)
    }

    if (currentOutgoing?.item.mediaType === 'Video') {
      animateTransitionElement(
        videoSlotRefs.current[currentOutgoing.slot],
        effect,
        'out',
        currentOutgoing.direction
      )
    }
  }, [activated, transitionKey, activeSlot, currentItem?.mediaType, manifest?.transitionEffect, scrollDirection])

  const handleInstallApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null)
    }
  }

  const handleActivateDisplay = async () => {
    const shouldMute = manifest?.audioMode === 'Muted'
    setMuted(shouldMute)
    if (manifest) {
      setVolume(manifest.volumePercent)
    }

    void requestPersistentDeviceStorage()

    const activeVideo = videoSlotRefs.current[activeSlot]
    const standByVideo = videoSlotRefs.current[activeSlot === 0 ? 1 : 0]
    const playPromises: Promise<void>[] = []

    if (activeVideo) {
      activeVideo.muted = shouldMute
      activeVideo.volume = Math.max(0, Math.min(1, (manifest?.volumePercent ?? 80) / 100))
      if (currentItem?.mediaType === 'Video' && currentItem.mediaUrl) {
        const initialUrl = resolveMediaUrl(currentItem.mediaUrl) ?? currentItem.mediaUrl
        activeVideo.setAttribute('data-remote-src', currentItem.mediaUrl)
        activeVideo.setAttribute('data-active-src', initialUrl)
        activeVideo.src = initialUrl
      } else {
        activeVideo.src = SILENT_PROBE_WAV
      }
      playPromises.push(activeVideo.play().catch(() => {}))
    }

    if (standByVideo) {
      standByVideo.muted = true
      standByVideo.src = SILENT_PROBE_WAV
      playPromises.push(standByVideo.play().catch(() => {}))
    }

    await Promise.allSettled(playPromises)

    if (activeVideo && currentItem?.mediaType !== 'Video') {
      activeVideo.pause()
      activeVideo.removeAttribute('src')
      activeVideo.removeAttribute('data-active-src')
      activeVideo.removeAttribute('data-remote-src')
    }
    if (standByVideo) {
      standByVideo.pause()
      standByVideo.removeAttribute('src')
      standByVideo.removeAttribute('data-active-src')
      standByVideo.removeAttribute('data-remote-src')
    }

    setActivated(true)

    try {
      if (containerRef.current && document.fullscreenEnabled && !document.fullscreenElement) {
        await containerRef.current.requestFullscreen()
      }
    } catch {
      // iPhone/older iPads use Add to Home Screen
    }

    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: string) => Promise<unknown> } }
      await nav.wakeLock?.request('screen')
    } catch {
      // Older iPads rely on Auto-Lock: Never
    }
  }

  const pairWithCode = useCallback(
    async (rawCode: string) => {
      setPairError(null)
      setPairingBusy(true)
      try {
        const paired = await pairDisplayDevice(normalizedCode, rawCode)
        localStorage.setItem(tokenStorageKey(normalizedCode), paired.deviceToken)
        saveLastPairedDisplayCode(normalizedCode)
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
    const match = /^#pair=([A-Za-z0-9]+)/.exec(window.location.hash)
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
    writePendingTelemetry(normalizedCode, {
      played: playedDeltaRef.current,
      errors: errorDeltaRef.current
    })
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

  const handleVideoEnded = (slotIndex: 0 | 1) => {
    if (slotIndex !== activeSlot || !activated || !currentItem || currentItem.mediaType !== 'Video') return

    const activeVideo = videoSlotRefs.current[activeSlot]
    const liveDuration =
      activeVideo && Number.isFinite(activeVideo.duration) && activeVideo.duration > 0
        ? activeVideo.duration
        : naturalVideoDuration

    const { mode, targetSeconds } = resolveVideoPlaybackBehavior(
      currentItem.durationSeconds,
      liveDuration
    )

    const elapsedMs =
      slotElapsedMsRef.current +
      (playStartedAtRef.current !== null ? Date.now() - playStartedAtRef.current : 0)

    if (mode === 'loop_until_duration' && elapsedMs < targetSeconds * 1000 - 400 && activeVideo) {
      const remoteUrl = currentItem.mediaUrl
      const targetUrl = resolveMediaUrl(remoteUrl) ?? remoteUrl
      if (remoteUrl && targetUrl && activeVideo.getAttribute('data-active-src') !== targetUrl) {
        activeVideo.setAttribute('data-remote-src', remoteUrl)
        activeVideo.setAttribute('data-active-src', targetUrl)
        activeVideo.src = targetUrl
        activeVideo.load()
      } else {
        activeVideo.currentTime = 0
      }
      void activeVideo.play().catch(() => {})
      return
    }

    advanceNext()
  }

  const renderedVideoSlots = ([0, 1] as const).map((slotIndex) => {
    const isIncomingVisible =
      activated && slotIndex === activeSlot && currentItem?.mediaType === 'Video' && Boolean(currentItem.mediaUrl)
    const isOutgoingVisible =
      activated && outgoingSlide?.slot === slotIndex && outgoingSlide.item.mediaType === 'Video'

    return (
      <video
        key={slotIndex}
        ref={(el) => {
          videoSlotRefs.current[slotIndex] = el
        }}
        playsInline
        preload="auto"
        muted={slotIndex === activeSlot ? muted : true}
        onLoadedMetadata={(e) => {
          if (slotIndex !== activeSlot) return
          const dur = e.currentTarget.duration
          if (Number.isFinite(dur) && dur > 0) {
            setNaturalVideoDuration(dur)
          }
        }}
        onEnded={() => handleVideoEnded(slotIndex)}
        onError={() => {
          if (activated && slotIndex === activeSlot && currentItem?.mediaType === 'Video') {
            handleMediaError()
          }
        }}
        style={{ willChange: 'transform, opacity' }}
        className={
          isIncomingVisible
            ? 'pointer-events-none absolute inset-0 z-20 h-full w-full object-contain'
            : isOutgoingVisible
              ? 'pointer-events-none absolute inset-0 z-10 h-full w-full object-contain'
              : 'pointer-events-none invisible absolute inset-0 -z-10 h-full w-full object-contain opacity-0'
        }
      />
    )
  })

  if (!deviceToken) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-3xl border border-gold-400/25 bg-slate-900/90 p-8 shadow-2xl shadow-black/60 backdrop-blur-xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
              <Monitor className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Pair Display Screen</h1>
              <p className="text-xs text-slate-400">Device Code: <span className="font-mono text-gold-300">{normalizedCode}</span></p>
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
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-lg tracking-widest text-white placeholder:text-slate-600 focus:border-gold-400 focus:outline-none"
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
              className="w-full rounded-xl bg-gold-metallic py-3 text-sm font-semibold text-[#150724] transition disabled:opacity-50"
            >
              {pairingBusy ? 'Connecting Display...' : 'Connect Screen'}
            </button>
          </form>

          <p className="mt-5 rounded-xl border border-gold-400/15 bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-400">
            Need a pairing code? Open{' '}
            <a href="/app/displays" className="font-medium text-gold-300 hover:text-gold-200">
              Dashboard → Displays
            </a>{' '}
            and click <strong>Launch Screen</strong> or <strong>Pairing Code</strong>.
          </p>
        </div>
      </div>
    )
  }

  if (!activated) {
    return (
      <div
        ref={containerRef}
        className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-slate-950 p-6 text-center"
      >
        {renderedVideoSlots}
        <div
          className="pointer-events-none absolute inset-0 opacity-35 blur-3xl"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${!manifest?.primaryColor || manifest.primaryColor.toUpperCase() === '#6366F1' ? '#823fd1' : manifest.primaryColor}, transparent 62%), radial-gradient(circle at 82% 18%, rgba(223, 177, 82, 0.22), transparent 52%)`
          }}
        />
        <div className="relative z-10 max-w-lg rounded-3xl border border-gold-400/25 bg-slate-900/85 p-8 shadow-2xl shadow-black/70 backdrop-blur-xl sm:p-10">
          {manifest?.businessLogoUrl && (
            <img
              src={resolveMediaUrl(manifest.businessLogoUrl)}
              alt={manifest.businessName}
              className="mx-auto mb-5 h-14 w-auto rounded-lg object-contain"
            />
          )}
          <span className="inline-flex items-center gap-2 rounded-full border border-gold-400/35 bg-gold-400/10 px-3 py-1 text-xs font-medium text-gold-300">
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
          {syncState.totalCount > 0 && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/75 px-3 py-1 text-xs">
              {syncState.cachedCount >= syncState.totalCount && !syncState.syncing ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">
                    Offline ready ({syncState.cachedCount}/{syncState.totalCount} saved locally)
                  </span>
                </>
              ) : (
                <>
                  <RefreshCw className={`h-3.5 w-3.5 text-gold-300 ${syncState.syncing ? 'animate-spin' : ''}`} />
                  <span className="text-slate-300">
                    {isOnline
                      ? `Syncing offline vault (${syncState.cachedCount}/${syncState.totalCount})...`
                      : `Offline cache (${syncState.cachedCount}/${syncState.totalCount} available)`}
                  </span>
                </>
              )}
            </div>
          )}
          <p className="mt-4 rounded-xl border border-gold-400/15 bg-slate-950/75 p-3 text-xs text-slate-400">
            Tap once to unlock continuous video sound ({manifest?.audioMode === 'Muted' ? 'Configured: Muted' : `Audio at ${manifest?.volumePercent ?? 80}%`}). Cached media loops offline with zero mobile data.
          </p>
          <button
            onClick={() => void handleActivateDisplay()}
            className="mt-6 inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-gold-metallic px-8 py-4 text-base font-bold text-[#150724] shadow-xl shadow-gold-950/60 transition"
          >
            <Play className="h-5 w-5 fill-current" />
            Start Display
          </button>
          {installPrompt && !isStandaloneApp && (
            <button
              type="button"
              onClick={() => void handleInstallApp()}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gold-400/30 bg-slate-950/80 px-4 py-2.5 text-xs font-semibold text-gold-200 transition hover:bg-slate-900"
            >
              <Download className="h-4 w-4" />
              Install Local Screen App
            </button>
          )}
        </div>
      </div>
    )
  }

  const transitionClass =
    manifest?.transitionEffect === 'Scroll'
      ? scrollDirection === 'up'
        ? 'animate-sd-scroll-up-in'
        : 'animate-sd-scroll-down-in'
      : manifest?.transitionEffect === 'Slide'
        ? 'animate-sd-slide'
        : manifest?.transitionEffect === 'Fade'
          ? 'animate-sd-fade'
          : ''

  const outgoingImageClass =
    manifest?.transitionEffect === 'Scroll'
      ? outgoingSlide?.direction === 'up'
        ? 'animate-sd-scroll-up-out'
        : 'animate-sd-scroll-down-out'
      : 'opacity-0 transition-opacity duration-500'

  return (
    <div
      ref={containerRef}
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      onClick={revealHud}
      className="relative h-[100dvh] w-screen overflow-hidden bg-slate-950 select-none"
    >
      {/* Ambient studio glow behind vertical Reels & posters */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35 blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${!manifest?.primaryColor || manifest.primaryColor.toUpperCase() === '#6366F1' ? '#823fd1' : manifest.primaryColor}, #0a0414 70%)`
        }}
      />

      {renderedVideoSlots}

      {outgoingSlide?.item.mediaType === 'Image' && outgoingSlide.item.mediaUrl && (
        <div
          key={`out-${outgoingSlide.item.playlistItemId}-${outgoingSlide.key}`}
          className={`pointer-events-none absolute inset-0 z-10 h-full w-full ${outgoingImageClass}`}
        >
          <img
            src={resolveMediaUrl(outgoingSlide.item.mediaUrl)}
            alt=""
            className="h-full w-full object-contain"
          />
        </div>
      )}

      {activated && muted && manifest?.audioMode !== 'Muted' && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            setMuted(false)
            const activeVideo = videoSlotRefs.current[activeSlot]
            if (activeVideo) {
              activeVideo.muted = false
              activeVideo.volume = Math.max(0, Math.min(1, volume / 100))
              void activeVideo.play().catch(() => {})
            }
          }}
          className="absolute left-6 top-5 z-30 flex items-center gap-2 rounded-full border border-gold-300/60 bg-gold-metallic px-4 py-2 text-xs font-bold text-[#150724] shadow-lg backdrop-blur-md transition"
        >
          <Volume2 className="h-4 w-4" />
          Tap to Enable Sound
        </button>
      )}

      {currentItem ? (
        <div
          key={`${currentItem.playlistItemId}-${transitionKey}`}
          className={
            currentItem.mediaType === 'Video'
              ? 'pointer-events-none absolute inset-0 z-20 h-full w-full'
              : `relative h-full w-full ${transitionClass}`
          }
        >
          {currentItem.mediaType === 'Image' && currentItem.mediaUrl && (
            <>
              <img
                src={resolveMediaUrl(currentItem.mediaUrl)}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-3xl"
              />
              <img
                src={resolveMediaUrl(currentItem.mediaUrl)}
                alt={currentItem.title}
                onError={handleMediaError}
                className="relative z-10 h-full w-full object-contain"
              />
            </>
          )}

          {currentItem.mediaType === 'Embed' && (
            <div className="relative z-10 flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0a0414] via-amethyst-950 to-amethyst-900 p-8">
              {!isOnline ? (
                <div className="max-w-md rounded-3xl border border-gold-400/25 bg-slate-900/90 p-8 text-center shadow-2xl">
                  <WifiOff className="mx-auto mb-3 h-8 w-8 text-amber-400" />
                  <h3 className="text-lg font-bold text-white">{currentItem.title}</h3>
                  <p className="mt-2 text-xs text-slate-400">
                    Live Instagram link items pause without internet. Locally cached videos and posters continue looping automatically.
                  </p>
                </div>
              ) : getInstagramEmbedUrl(currentItem.permalink ?? currentItem.mediaUrl) ? (
                <iframe
                  src={getInstagramEmbedUrl(currentItem.permalink ?? currentItem.mediaUrl)!}
                  title={currentItem.title}
                  className="h-[88vh] w-full max-w-[440px] rounded-2xl border border-gold-400/25 bg-white shadow-2xl"
                  allow="autoplay; encrypted-media"
                />
              ) : (
                <div className="text-center text-slate-300">
                  <p className="text-xl font-semibold">{currentItem.title}</p>
                </div>
              )}
            </div>
          )}

          <div className="pointer-events-none absolute bottom-5 left-6 z-20 flex items-center gap-3 rounded-2xl border border-gold-400/25 bg-[#120722]/80 px-4 py-2 shadow-lg shadow-black/40 backdrop-blur-md">
            {manifest?.businessLogoUrl && (
              <img
                src={resolveMediaUrl(manifest.businessLogoUrl)}
                alt=""
                className="h-7 w-7 rounded-md object-contain"
              />
            )}
            <div className="text-left">
              <p className="text-xs font-semibold tracking-wide text-white/95">
                {manifest?.businessName}
                {items.length > 1 && (
                  <span className="ml-2 rounded-full border border-gold-400/25 bg-gold-400/15 px-2 py-0.5 text-[10px] font-medium text-gold-200">
                    {(activeIndex % items.length) + 1} / {items.length}
                  </span>
                )}
              </p>
              <p className="text-[11px] text-white/65">{currentItem.title}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-8 text-center">
          {manifest?.businessLogoUrl && (
            <img
              src={resolveMediaUrl(manifest.businessLogoUrl)}
              alt=""
              className="mb-4 h-16 w-auto object-contain"
            />
          )}
          <h2 className="text-2xl font-bold text-white">{manifest?.businessName ?? 'Social Display'}</h2>
          <p className="mt-2 text-sm text-slate-400">
            No active media items in the assigned playlist yet. Add media from your dashboard to start playing.
          </p>
        </div>
      )}

      {nextItem?.mediaUrl && nextItem.mediaType === 'Image' && !localBlobUrls[nextItem.mediaUrl] && (
        <link rel="preload" as="image" href={nextItem.mediaUrl} />
      )}

      <div
        className={`absolute right-5 top-5 z-30 flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 backdrop-blur-md transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <span className="flex items-center gap-1.5 px-2">
          {isOnline && realtimeConnected ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          )}
          {!isOnline ? 'Offline' : manifestError ? 'Cached' : 'Live'}
          {syncState.totalCount > 0 && (
            <span className="ml-1 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-gold-200">
              {syncState.cachedCount}/{syncState.totalCount}
            </span>
          )}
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
