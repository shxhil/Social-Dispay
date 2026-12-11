import type { PlaybackManifest } from '../types/api'

export const MEDIA_VAULT_CACHE_NAME = 'sd-media-vault-v1'
export const LAST_DISPLAY_CODE_KEY = 'sd_last_paired_display_code'

export interface OfflineSyncState {
  totalCount: number
  cachedCount: number
  failedCount: number
  syncing: boolean
}

export interface PendingTelemetry {
  played: number
  errors: number
}

export interface CacheStorageLike {
  match(request: string): Promise<Response | undefined>
  put(request: string, response: Response): Promise<void>
  delete(request: string): Promise<boolean>
  keys(): Promise<readonly { url: string }[]>
}

export interface SyncVaultDeps {
  cache?: CacheStorageLike | null
  fetchFn?: typeof fetch
  createObjectUrl?: (blob: Blob) => string
  revokeObjectUrl?: (url: string) => void
  isOnline?: () => boolean
}

export interface SyncVaultOptions {
  existingObjectUrls: Map<string, string>
  signal?: AbortSignal
  onProgress?: (state: OfflineSyncState) => void
  onEntryReady?: (remoteUrl: string, objectUrl: string) => void
  deps?: SyncVaultDeps
}

export interface SyncVaultResult {
  objectUrls: Map<string, string>
  totalCount: number
  cachedCount: number
  failedCount: number
  aborted: boolean
}

function pendingTelemetryStorageKey(deviceCode: string): string {
  return `sd_pending_telemetry_${deviceCode.toUpperCase()}`
}

export function saveLastPairedDisplayCode(deviceCode: string): void {
  const normalized = deviceCode.trim().toUpperCase()
  if (!/^[A-Z0-9-]{4,24}$/.test(normalized)) return
  try {
    localStorage.setItem(LAST_DISPLAY_CODE_KEY, normalized)
  } catch {
    // Ignore storage restriction errors
  }
}

export function readLastPairedDisplayCode(): string | null {
  try {
    const raw = localStorage.getItem(LAST_DISPLAY_CODE_KEY)?.trim().toUpperCase()
    if (!raw || !/^[A-Z0-9-]{4,24}$/.test(raw)) return null
    return raw
  } catch {
    return null
  }
}

export function readPendingTelemetry(deviceCode: string): PendingTelemetry {
  if (!deviceCode) return { played: 0, errors: 0 }
  try {
    const raw = localStorage.getItem(pendingTelemetryStorageKey(deviceCode))
    if (!raw) return { played: 0, errors: 0 }
    const parsed = JSON.parse(raw) as Partial<PendingTelemetry>
    return {
      played: Math.max(0, Math.floor(Number(parsed.played ?? 0))),
      errors: Math.max(0, Math.floor(Number(parsed.errors ?? 0)))
    }
  } catch {
    return { played: 0, errors: 0 }
  }
}

export function writePendingTelemetry(deviceCode: string, pending: PendingTelemetry): void {
  if (!deviceCode) return
  try {
    if (pending.played <= 0 && pending.errors <= 0) {
      localStorage.removeItem(pendingTelemetryStorageKey(deviceCode))
      return
    }
    localStorage.setItem(
      pendingTelemetryStorageKey(deviceCode),
      JSON.stringify({
        played: Math.max(0, Math.floor(pending.played)),
        errors: Math.max(0, Math.floor(pending.errors))
      })
    )
  } catch {
    // Ignore storage restriction errors
  }
}

export function collectCacheableUrls(manifest: PlaybackManifest | null): string[] {
  if (!manifest) return []
  const urls = new Set<string>()

  const addIfHttp = (candidate?: string | null) => {
    const trimmed = candidate?.trim()
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
      urls.add(trimmed)
    }
  }

  addIfHttp(manifest.businessLogoUrl)
  for (const item of manifest.items) {
    if (item.mediaType === 'Embed') continue
    addIfHttp(item.mediaUrl)
  }

  return Array.from(urls)
}

export function revokeObjectUrlMap(
  map: Map<string, string>,
  revokeObjectUrl: (url: string) => void = (url) => URL.revokeObjectURL(url)
): void {
  for (const objUrl of map.values()) {
    try {
      revokeObjectUrl(objUrl)
    } catch {
      // Safe cleanup
    }
  }
  map.clear()
}

export async function requestPersistentDeviceStorage(): Promise<void> {
  try {
    const nav = navigator as Navigator & {
      storage?: { persist?: () => Promise<boolean> }
    }
    await nav.storage?.persist?.()
  } catch {
    // Optional browser capability
  }
}

async function openMediaVaultCache(deps?: SyncVaultDeps): Promise<CacheStorageLike | null> {
  if (deps && 'cache' in deps) {
    return deps.cache ?? null
  }
  if (typeof caches === 'undefined') {
    return null
  }
  try {
    return await caches.open(MEDIA_VAULT_CACHE_NAME)
  } catch {
    return null
  }
}

/**
 * Synchronizes uploaded manifest media into Cache Storage and resolves local blob URLs
 * so active playlists play from device storage with zero network downloads per loop.
 */
export async function syncManifestMediaVault(
  urls: string[],
  options: SyncVaultOptions
): Promise<SyncVaultResult> {
  const { existingObjectUrls, signal, onProgress, onEntryReady, deps } = options
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)))
  const targetSet = new Set(uniqueUrls)

  const fetchFn = deps?.fetchFn ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
  const createObjectUrl = deps?.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revokeObjectUrl = deps?.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url))
  const isOnline = deps?.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine))

  const nextMap = new Map<string, string>()
  for (const [url, objectUrl] of existingObjectUrls.entries()) {
    if (targetSet.has(url)) {
      nextMap.set(url, objectUrl)
    } else {
      try {
        revokeObjectUrl(objectUrl)
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  const newlyCreatedUrls: string[] = []
  const rollbackCreated = () => {
    for (const url of newlyCreatedUrls) {
      const objUrl = nextMap.get(url)
      if (objUrl) {
        try {
          revokeObjectUrl(objUrl)
        } catch {
          // Safe cleanup
        }
        nextMap.delete(url)
      }
    }
  }

  const totalCount = uniqueUrls.length
  let cachedCount = 0
  let failedCount = 0

  const emitProgress = (syncing: boolean) => {
    onProgress?.({ totalCount, cachedCount, failedCount, syncing })
  }

  emitProgress(totalCount > 0)

  const cache = await openMediaVaultCache(deps)
  if (cache) {
    try {
      const cachedKeys = await cache.keys()
      await Promise.all(
        cachedKeys
          .filter((req) => !targetSet.has(req.url))
          .map((req) => cache.delete(req.url))
      )
    } catch {
      // Non-fatal cache pruning failure
    }
  }

  for (const url of uniqueUrls) {
    if (signal?.aborted) {
      rollbackCreated()
      return { objectUrls: existingObjectUrls, totalCount, cachedCount, failedCount, aborted: true }
    }

    if (nextMap.has(url)) {
      cachedCount += 1
      emitProgress(true)
      continue
    }

    try {
      const cachedRes = cache ? await cache.match(url) : undefined
      if (cachedRes) {
        const blob = await cachedRes.blob()
        if (signal?.aborted) {
          rollbackCreated()
          return { objectUrls: existingObjectUrls, totalCount, cachedCount, failedCount, aborted: true }
        }
        const objectUrl = createObjectUrl(blob)
        nextMap.set(url, objectUrl)
        newlyCreatedUrls.push(url)
        onEntryReady?.(url, objectUrl)
        cachedCount += 1
        emitProgress(true)
        continue
      }

      if (!isOnline()) {
        failedCount += 1
        emitProgress(true)
        continue
      }

      const response = await fetchFn(url, { mode: 'cors', signal })
      if (!response.ok) {
        failedCount += 1
        emitProgress(true)
        continue
      }

      if (cache) {
        try {
          await cache.put(url, response.clone())
        } catch {
          // Storage quota tight: keep playing using downloaded blob below
        }
      }

      const blob = await response.blob()
      if (signal?.aborted) {
        rollbackCreated()
        return { objectUrls: existingObjectUrls, totalCount, cachedCount, failedCount, aborted: true }
      }

      const objectUrl = createObjectUrl(blob)
      nextMap.set(url, objectUrl)
      newlyCreatedUrls.push(url)
      onEntryReady?.(url, objectUrl)
      cachedCount += 1
      emitProgress(true)
    } catch {
      if (signal?.aborted) {
        rollbackCreated()
        return { objectUrls: existingObjectUrls, totalCount, cachedCount, failedCount, aborted: true }
      }
      failedCount += 1
      emitProgress(true)
    }
  }

  emitProgress(false)
  return {
    objectUrls: nextMap,
    totalCount,
    cachedCount,
    failedCount,
    aborted: false
  }
}
