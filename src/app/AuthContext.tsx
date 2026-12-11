import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { fetchOwnApprovalRecord } from '../lib/approvalService'
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  supabase
} from '../lib/supabase'
import {
  formatDisplayIdentifier,
  resolveAuthEmail,
  validateUsername
} from '../lib/validation'
import type {
  AccountApprovalInfo,
  AuthSessionState,
  TenantRole,
  UserBusinessSummary
} from '../types/api'

interface AuthContextValue {
  session: AuthSessionState | null
  approval: AccountApprovalInfo | null
  loading: boolean
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<AccountApprovalInfo | null>
  register: (payload: { username: string; password: string }) => Promise<{ emailSent: boolean }>
  switchBusiness: (businessId: string) => void
  logout: () => Promise<void>
  refreshBusinesses: () => Promise<void>
  refreshApprovalStatus: () => Promise<AccountApprovalInfo | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)
const ACTIVE_BUSINESS_KEY = 'sd_active_business_id'

async function loadMembershipsForUser(user: User): Promise<UserBusinessSummary[]> {
  const { data, error } = await supabase
    .from('business_members')
    .select('business_id, role, businesses ( id, name, slug )')
    .eq('user_id', user.id)
    .eq('is_active', true)

  if (error) throw new Error(error.message)

  let rows = (data ?? []) as Array<{
    business_id: string
    role: TenantRole
    businesses: { id: string; name: string; slug: string } | { id: string; name: string; slug: string }[] | null
  }>

  if (rows.length === 0 && user.user_metadata?.pending_business_name) {
    const { error: rpcError } = await supabase.rpc('register_workspace', {
      p_business_name: String(user.user_metadata.pending_business_name),
      p_industry: user.user_metadata.pending_industry ? String(user.user_metadata.pending_industry) : null,
      p_timezone: user.user_metadata.pending_timezone ? String(user.user_metadata.pending_timezone) : 'UTC'
    })
    if (rpcError) throw new Error(rpcError.message)

    const retry = await supabase
      .from('business_members')
      .select('business_id, role, businesses ( id, name, slug )')
      .eq('user_id', user.id)
      .eq('is_active', true)
    if (retry.error) throw new Error(retry.error.message)
    rows = (retry.data ?? []) as typeof rows
  }

  return rows
    .map((r) => {
      const b = Array.isArray(r.businesses) ? r.businesses[0] : r.businesses
      if (!b) return null
      return {
        businessId: r.business_id,
        name: b.name,
        slug: b.slug,
        role: r.role
      }
    })
    .filter((x): x is UserBusinessSummary => x !== null)
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSessionState | null>(null)
  const [approval, setApproval] = useState<AccountApprovalInfo | null>(null)
  const [loading, setLoading] = useState(true)

  const syncUser = useCallback(
    async (user: User | null, throwOnError = false): Promise<AccountApprovalInfo | null> => {
      if (!user) {
        setSession(null)
        setApproval(null)
        setLoading(false)
        return null
      }

      try {
        const approvalRecord = await fetchOwnApprovalRecord(user.id)
        const fallbackUsername =
          typeof user.user_metadata?.username === 'string'
            ? user.user_metadata.username
            : formatDisplayIdentifier(user.email ?? '', user.user_metadata).replace(/^@/, '')

        const effectiveApproval: AccountApprovalInfo = approvalRecord ?? {
          userId: user.id,
          username: fallbackUsername,
          businessName: fallbackUsername,
          status: 'pending',
          emailDeliveryStatus: 'not_configured',
          requestedAt: user.created_at
        }

        setApproval(effectiveApproval)

        if (effectiveApproval.status !== 'approved') {
          setSession(null)
          return effectiveApproval
        }

        const businesses = await loadMembershipsForUser(user)
        if (businesses.length === 0) {
          setSession(null)
          throw new Error('Your workspace membership is not active yet.')
        }

        const preferred = localStorage.getItem(ACTIVE_BUSINESS_KEY)
        const active = businesses.find((b) => b.businessId === preferred) ?? businesses[0]
        localStorage.setItem(ACTIVE_BUSINESS_KEY, active.businessId)

        setSession({
          userId: user.id,
          email: formatDisplayIdentifier(user.email ?? '', user.user_metadata),
          fullName:
            (user.user_metadata?.full_name as string) ||
            formatDisplayIdentifier(user.email ?? '', user.user_metadata) ||
            'Owner',
          activeBusinessId: active.businessId,
          activeRole: active.role,
          isPlatformAdmin: user.app_metadata?.is_platform_admin === true,
          businesses
        })
        return effectiveApproval
      } catch (err) {
        setSession(null)
        if (throwOnError) {
          throw err
        }
        return null
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    void supabase.auth.getSession().then(({ data }) => {
      void syncUser(data.session?.user ?? null)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void syncUser(nextSession?.user ?? null)
    })

    return () => {
      sub.subscription.unsubscribe()
    }
  }, [syncUser])

  const login = async (username: string, password: string) => {
    if (!isSupabaseConfigured) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY configuration.')
    }
    const resolvedEmail = resolveAuthEmail(username)
    const { data, error } = await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password
    })
    if (error) {
      const msg = error.message.toLowerCase().includes('invalid login credentials')
        ? 'Incorrect username or password.'
        : error.message
      throw new Error(msg)
    }
    const resolvedInfo = await syncUser(data.user, true)
    return resolvedInfo
  }

  const register = async (payload: { username: string; password: string }) => {
    if (!isSupabaseConfigured) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY configuration.')
    }

    validateUsername(payload.username)
    if (payload.password.length < 6) {
      throw new Error('Password must be at least 6 characters.')
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/username-signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY
      },
      body: JSON.stringify({
        username: payload.username.trim(),
        password: payload.password
      })
    })

    const body = (await res.json().catch(() => ({}))) as {
      error?: string
      emailSent?: boolean
    }
    if (!res.ok) {
      throw new Error(body.error || 'Could not create account.')
    }

    await login(payload.username, payload.password)
    return { emailSent: Boolean(body.emailSent) }
  }

  const switchBusiness = (businessId: string) => {
    if (!session) return
    const target = session.businesses.find((b) => b.businessId === businessId)
    if (!target) return
    localStorage.setItem(ACTIVE_BUSINESS_KEY, businessId)
    setSession({
      ...session,
      activeBusinessId: target.businessId,
      activeRole: target.role
    })
  }

  const logout = async () => {
    await supabase.auth.signOut()
    localStorage.removeItem(ACTIVE_BUSINESS_KEY)
    setSession(null)
    setApproval(null)
  }

  const refreshBusinesses = async () => {
    const { data } = await supabase.auth.getUser()
    await syncUser(data.user ?? null)
  }

  const refreshApprovalStatus = async () => {
    await supabase.auth.refreshSession().catch(() => null)
    const { data } = await supabase.auth.getUser()
    return await syncUser(data.user ?? null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        approval,
        loading,
        isAuthenticated: Boolean(session && approval?.status === 'approved'),
        login,
        register,
        switchBusiness,
        logout,
        refreshBusinesses,
        refreshApprovalStatus
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
