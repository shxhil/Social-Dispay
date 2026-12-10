import React, { createContext, useContext, useState } from 'react'
import { apiRequest, getStoredSession, setStoredSession } from '../lib/apiClient'
import type { AuthResponse } from '../types/api'

interface AuthContextValue {
  session: AuthResponse | null
  isAuthenticated: boolean
  login: (email: string, password: string) => Promise<void>
  register: (payload: {
    fullName: string
    email: string
    password: string
    businessName: string
    industry?: string
    timeZoneId?: string
  }) => Promise<void>
  switchBusiness: (businessId: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthResponse | null>(() => getStoredSession())

  const persist = (next: AuthResponse | null) => {
    setStoredSession(next)
    setSession(next)
  }

  const login = async (email: string, password: string) => {
    const res = await apiRequest<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    })
    persist(res)
  }

  const register = async (payload: {
    fullName: string
    email: string
    password: string
    businessName: string
    industry?: string
    timeZoneId?: string
  }) => {
    const res = await apiRequest<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
    persist(res)
  }

  const switchBusiness = async (businessId: string) => {
    const res = await apiRequest<AuthResponse>('/api/auth/switch-business', {
      method: 'POST',
      body: JSON.stringify({ businessId })
    })
    persist(res)
  }

  const logout = async () => {
    try {
      await apiRequest<void>('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session?.refreshToken ?? null })
      })
    } catch {
      // Ignore network errors on logout cleanup
    }
    persist(null)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        isAuthenticated: Boolean(session?.accessToken),
        login,
        register,
        switchBusiness,
        logout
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
