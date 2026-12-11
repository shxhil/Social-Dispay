import React, { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { MonitorPlay } from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { Button, Card } from '../../components/ui/UiPrimitives'
import { isSupabaseConfigured } from '../../lib/supabase'

function SetupWarning() {
  if (isSupabaseConfigured) return null
  return (
    <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
      Missing <code>VITE_SUPABASE_URL</code> or <code>VITE_SUPABASE_ANON_KEY</code>. Add both in Vercel Environment Variables (or local <code>.env</code>).
    </div>
  )
}

export function LoginPage() {
  const { login, isAuthenticated, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login(username, password)
      navigate('/app/overview')
    } catch (err) {
      setError((err as Error).message || 'Unable to sign in.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <Card className="w-full max-w-md p-8">
        <SetupWarning />
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Sign in to Social Display</h1>
            <p className="text-xs text-slate-400">Enter your username and password</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-gold-400 focus:outline-none"
              placeholder="purplebee"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-gold-400 focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading} className="w-full py-2.5">
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          New here?{' '}
          <Link to="/register" className="font-medium text-gold-300 hover:text-gold-200">
            Create account
          </Link>
        </p>
      </Card>
    </div>
  )
}

export function RegisterPage() {
  const { register, isAuthenticated, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await register({ username, password })
      navigate('/app/overview')
    } catch (err) {
      setError((err as Error).message || 'Registration failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <Card className="w-full max-w-md p-8">
        <SetupWarning />
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Create Account</h1>
            <p className="text-xs text-slate-400">Choose a username and password to start</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-gold-400 focus:outline-none"
              placeholder="purplebee"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              3–32 characters: letters, numbers, dots, underscores, or hyphens.
            </p>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Password (6+ characters)</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-gold-400 focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading} className="w-full py-2.5">
            {loading ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-gold-300 hover:text-gold-200">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  )
}
