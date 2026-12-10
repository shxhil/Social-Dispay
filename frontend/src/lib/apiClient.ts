import type { AuthResponse } from '../types/api'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5080').replace(/\/$/, '')

const AUTH_STORAGE_KEY = 'sd_auth_session'

export class ApiError extends Error {
  status: number
  detail: string
  errors?: Record<string, string[]>

  constructor(status: number, detail: string, errors?: Record<string, string[]>) {
    super(detail)
    this.status = status
    this.detail = detail
    this.errors = errors
  }
}

export function getStoredSession(): AuthResponse | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AuthResponse) : null
  } catch {
    return null
  }
}

export function setStoredSession(session: AuthResponse | null): void {
  if (!session) {
    localStorage.removeItem(AUTH_STORAGE_KEY)
    return
  }
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session))
}

let refreshInFlight: Promise<AuthResponse | null> | null = null

async function refreshSession(): Promise<AuthResponse | null> {
  if (refreshInFlight) return refreshInFlight

  refreshInFlight = (async () => {
    const current = getStoredSession()
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current?.refreshToken ?? null })
      })
      if (!res.ok) {
        setStoredSession(null)
        return null
      }
      const next = (await res.json()) as AuthResponse
      setStoredSession(next)
      return next
    } catch {
      return null
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const body = await res.json()
    const detail = body.detail || body.title || body.message || `Request failed (${res.status})`
    return new ApiError(res.status, detail, body.errors)
  } catch {
    return new ApiError(res.status, `Request failed with status ${res.status}`)
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const session = getStoredSession()
  const headers = new Headers(options.headers)

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (session?.accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${session.accessToken}`)
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include'
  })

  if (res.status === 401 && retryOn401 && !path.startsWith('/api/auth/')) {
    const refreshed = await refreshSession()
    if (refreshed?.accessToken) {
      return apiRequest<T>(path, options, false)
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res)
  }

  if (res.status === 204) {
    return undefined as T
  }

  return (await res.json()) as T
}

export async function deviceApiRequest<T>(
  path: string,
  deviceToken: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  headers.set('Authorization', `Bearer ${deviceToken}`)

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  })

  if (!res.ok) {
    throw await parseErrorResponse(res)
  }

  if (res.status === 204) {
    return undefined as T
  }

  return (await res.json()) as T
}
