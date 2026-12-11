import type { MediaType } from '../types/api'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024
export const MAX_FREE_STORAGE_MB = 1024

const ALLOWED_FILE_SPECS: Record<string, { type: MediaType; mimes: string[] }> = {
  '.jpg': { type: 'Image', mimes: ['image/jpeg', 'image/pjpeg'] },
  '.jpeg': { type: 'Image', mimes: ['image/jpeg', 'image/pjpeg'] },
  '.png': { type: 'Image', mimes: ['image/png'] },
  '.webp': { type: 'Image', mimes: ['image/webp'] },
  '.mp4': { type: 'Video', mimes: ['video/mp4'] },
  '.webm': { type: 'Video', mimes: ['video/webm'] }
}

export function validateUploadMetadata(file: { name: string; type: string; size: number }): {
  ext: string
  mediaType: MediaType
} {
  const dotIdx = file.name.lastIndexOf('.')
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : ''
  const spec = ALLOWED_FILE_SPECS[ext]
  if (!spec) {
    throw new Error('Unsupported file type. Allowed: .jpg, .jpeg, .png, .webp, .mp4, .webm.')
  }

  const normalizedType = file.type.toLowerCase()
  if (
    normalizedType &&
    normalizedType !== 'application/octet-stream' &&
    !spec.mimes.includes(normalizedType)
  ) {
    throw new Error(`MIME type '${file.type}' does not match extension '${ext}'.`)
  }

  const maxBytes = spec.type === 'Image' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(
      `File size must be between 1 byte and ${maxBytes / (1024 * 1024)} MB (Supabase free plan limit).`
    )
  }

  return { ext, mediaType: spec.type }
}

export async function validateMagicBytes(file: File, ext: string): Promise<void> {
  const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (buf.length < 4) {
    throw new Error('File appears empty or corrupted.')
  }

  const match = (() => {
    switch (ext) {
      case '.jpg':
      case '.jpeg':
        return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
      case '.png':
        return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
      case '.webp':
        return (
          buf.length >= 12 &&
          buf[0] === 0x52 &&
          buf[1] === 0x49 &&
          buf[2] === 0x46 &&
          buf[3] === 0x46 &&
          buf[8] === 0x57 &&
          buf[9] === 0x45 &&
          buf[10] === 0x42 &&
          buf[11] === 0x50
        )
      case '.mp4':
        return (
          buf.length >= 8 &&
          buf[4] === 0x66 &&
          buf[5] === 0x74 &&
          buf[6] === 0x79 &&
          buf[7] === 0x70
        )
      case '.webm':
        return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3
      default:
        return false
    }
  })()

  if (!match) {
    throw new Error(`Uploaded file content does not match a valid ${ext} signature.`)
  }
}

export interface InstagramUrlInspection {
  isValid: boolean
  normalizedUrl: string
  shortCode: string | null
  titleSuggestion: string | null
  warningMessage: string
}

const IG_POST_REGEX = /^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)\/?/i

export function inspectInstagramUrl(rawUrl: string): InstagramUrlInspection {
  let uri: URL
  try {
    uri = new URL(rawUrl.trim())
  } catch {
    return {
      isValid: false,
      normalizedUrl: rawUrl,
      shortCode: null,
      titleSuggestion: null,
      warningMessage: 'Please enter a valid HTTP/HTTPS Instagram post or Reel URL.'
    }
  }

  const host = uri.hostname.toLowerCase()
  if (host !== 'instagram.com' && host !== 'www.instagram.com' && !host.endsWith('.instagram.com')) {
    return {
      isValid: false,
      normalizedUrl: rawUrl,
      shortCode: null,
      titleSuggestion: null,
      warningMessage: 'Please enter a valid Instagram URL (e.g., https://www.instagram.com/reel/...).'
    }
  }

  const match = IG_POST_REGEX.exec(uri.pathname)
  if (!match) {
    return {
      isValid: false,
      normalizedUrl: rawUrl,
      shortCode: null,
      titleSuggestion: null,
      warningMessage:
        'Profile URLs cannot be scraped under Meta policies. Enter an individual Post (/p/...) or Reel (/reel/...), or upload your video directly.'
    }
  }

  const kind = match[1].toLowerCase()
  const shortCode = match[2]
  const normalizedUrl = `https://www.instagram.com/${kind}/${shortCode}/`
  const isReel = kind === 'reel' || kind === 'reels' || kind === 'tv'

  return {
    isValid: true,
    normalizedUrl,
    shortCode,
    titleSuggestion: isReel ? `Instagram Reel (${shortCode})` : `Instagram Post (${shortCode})`,
    warningMessage:
      'Embed mode: Instagram controls iframe playback and audio. For full-screen native video with guaranteed sound, upload the MP4 directly.'
  }
}

export function generateDeviceCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  let suffix = ''
  for (const b of bytes) {
    suffix += alphabet[b % alphabet.length]
  }
  return `TV-${suffix}`
}

export function isDailyScheduleActive(
  dailyStartTime?: string | null,
  dailyEndTime?: string | null,
  daysOfWeekMask = 127,
  now = new Date()
): boolean {
  const dayBit = 1 << now.getDay()
  if ((daysOfWeekMask & dayBit) === 0) return false

  if (!dailyStartTime || !dailyEndTime) return true
  const [sh, sm] = dailyStartTime.split(':').map(Number)
  const [eh, em] = dailyEndTime.split(':').map(Number)
  if (Number.isNaN(sh) || Number.isNaN(sm) || Number.isNaN(eh) || Number.isNaN(em)) return true

  const nowMins = now.getHours() * 60 + now.getMinutes()
  const startMins = sh * 60 + sm
  const endMins = eh * 60 + em

  if (startMins <= endMins) {
    return nowMins >= startMins && nowMins <= endMins
  }
  // Cross-midnight schedule (e.g. 22:00 to 04:00)
  return nowMins >= startMins || nowMins <= endMins
}

const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,31}$/
const INTERNAL_AUTH_DOMAIN = 'users.socialdisplay.app'

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase()
}

export function validateUsername(raw: string): string {
  const normalized = normalizeUsername(raw)
  if (!USERNAME_REGEX.test(normalized)) {
    throw new Error(
      'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.'
    )
  }
  return normalized
}

export function resolveAuthEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase()
  if (trimmed.includes('@')) {
    return trimmed
  }
  const normalized = validateUsername(trimmed)
  return `u.${normalized}@${INTERNAL_AUTH_DOMAIN}`
}

export function formatDisplayIdentifier(
  email: string,
  metadata?: Record<string, unknown>
): string {
  const metaUsername = typeof metadata?.username === 'string' ? metadata.username : null
  if (metaUsername) return `@${metaUsername}`
  if (email.endsWith(`@${INTERNAL_AUTH_DOMAIN}`) && email.startsWith('u.')) {
    return `@${email.slice(2, email.indexOf('@'))}`
  }
  return email
}

export function normalizeDetectedDurationSeconds(rawSeconds: number): number {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) return 10
  return Math.max(3, Math.min(600, Math.round(rawSeconds)))
}

export async function detectVideoDurationSeconds(file: File): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null
  }
  return await new Promise<number | null>((resolve) => {
    const objectUrl = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'

    const finish = (seconds: number | null) => {
      window.clearTimeout(timeout)
      video.onloadedmetadata = null
      video.onerror = null
      video.removeAttribute('src')
      URL.revokeObjectURL(objectUrl)
      resolve(seconds)
    }

    const timeout = window.setTimeout(() => finish(null), 5000)

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(normalizeDetectedDurationSeconds(video.duration))
      } else {
        finish(null)
      }
    }

    video.onerror = () => finish(null)
    video.src = objectUrl
  })
}

export type VideoPlaybackMode = 'natural' | 'cutoff' | 'loop_until_duration'

export function resolveVideoPlaybackBehavior(
  configuredSeconds: number,
  naturalDurationSeconds: number | null
): { mode: VideoPlaybackMode; targetSeconds: number } {
  const safeConfigured = Math.max(3, Math.min(600, Math.round(configuredSeconds || 10)))
  if (!naturalDurationSeconds || !Number.isFinite(naturalDurationSeconds) || naturalDurationSeconds <= 0) {
    return { mode: 'natural', targetSeconds: safeConfigured }
  }

  const roundedNatural = Math.max(1, Math.round(naturalDurationSeconds))
  if (Math.abs(safeConfigured - roundedNatural) <= 1) {
    return { mode: 'natural', targetSeconds: safeConfigured }
  }
  if (safeConfigured < roundedNatural - 1) {
    return { mode: 'cutoff', targetSeconds: safeConfigured }
  }
  return { mode: 'loop_until_duration', targetSeconds: safeConfigured }
}
