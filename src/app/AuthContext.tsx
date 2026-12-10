import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { AuthSessionState, TenantRole, UserBusinessSummary } from '../types/api'

interface RegisterResult {
  needsEmailConfirmation: boolean
}

interface AuthContextValue {
  session: AuthSessionState | null
  loading: boolean
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  register: (payload: {
    fullName: string
    email: string
    password: string
    businessName: string
    industry?: string
    timeZoneId?: string
  }) => Promise<RegisterResult>
  switchBusiness: (businessId: string) => void
  logout: () => Promise<void>
  refreshBusinesses: () => Promise<void>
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

  // If user registered while email confirmation was enabled, auto-create workspace on first login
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
  const [loading, setLoading] = useState(true)

  const syncUser = useCallback(async (user: User | null) => {
    if (!user) {
      setSession(null)
      setLoading(false)
      return
    }

    try {
      const businesses = await loadMembershipsForUser(user)
      if (businesses.length === 0) {
        setSession(null)
        setLoading(false)
        return
      }

      const preferred = localStorage.getItem(ACTIVE_BUSINESS_KEY)
      const active = businesses.find((b) => b.businessId === preferred) ?? businesses[0]
      localStorage.setItem(ACTIVE_BUSINESS_KEY, active.businessId)

      setSession({
        userId: user.id,
        email: user.email ?? '',
        fullName: (user.user_metadata?.full_name as string) || user.email || 'Owner',
        activeBusinessId: active.businessId,
        activeRole: active.role,
        businesses
      })
    } catch {
      setSession(null)
    } finally {
      setLoading(false)
    }
  }, [])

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

  const login = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY configuration.')
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    })
    if (error) throw new Error(error.message)
    await syncUser(data.user)
  }

  const register = async (payload: {
    fullName: string
    email: string
    password: string
    businessName: string
    industry?: string
    timeZoneId?: string
  }): Promise<RegisterResult> => {
    if (!isSupabaseConfigured) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY configuration.')
    }

    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: payload.fullName.trim(),
          pending_business_name: payload.businessName.trim(),
          pending_industry: payload.industry ?? null,
          pending_timezone: payload.timeZoneId ?? 'UTC'
        }
      }
    })
    if (error) throw new Error(error.message)

    if (!data.session) {
      return { needsEmailConfirmation: true }
    }

    const { error: rpcErr } = await supabase.rpc('register_workspace', {
      p_business_name: payload.businessName.trim(),
      p_industry: payload.industry ?? null,
      p_timezone: payload.timeZoneId ?? 'UTC'
    })
    if (rpcErr) throw new Error(rpcErr.message)

    await syncUser(data.user)
    return { needsEmailConfirmation: false }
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
  }

  const refreshBusinesses = async () => {
    const { data } = await supabase.auth.getUser()
    await syncUser(data.user ?? null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        isAuthenticated: Boolean(session),
        login,
        register,
        switchBusiness,
        logout,
        refreshBusinesses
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
