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
  const [email, setEmail] = useState('')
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
      await login(email, password)
      navigate('/app/overview')
    } catch (err) {
      setError((err as Error).message || 'Unable to sign in.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8">
        <SetupWarning />
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Sign in to Social Display</h1>
            <p className="text-xs text-slate-400">Manage screens, playlists, and brand walls</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              placeholder="owner@mycafe.com"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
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
          New business?{' '}
          <Link to="/register" className="font-medium text-indigo-400 hover:text-indigo-300">
            Create free account
          </Link>
        </p>
      </Card>
    </div>
  )
}

export function RegisterPage() {
  const { register, isAuthenticated, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [industry, setIndustry] = useState('Cafe / Restaurant')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirmSent, setConfirmSent] = useState(false)
  const [loading, setLoading] = useState(false)

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await register({
        fullName,
        businessName,
        industry,
        email,
        password,
        timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      })
      if (res.needsEmailConfirmation) {
        setConfirmSent(true)
      } else {
        navigate('/app/overview')
      }
    } catch (err) {
      setError((err as Error).message || 'Registration failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <Card className="w-full max-w-md p-8">
        <SetupWarning />
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Create Business Account</h1>
            <p className="text-xs text-slate-400">Launch your first social display wall for free</p>
          </div>
        </div>

        {confirmSent ? (
          <div className="space-y-4 text-sm text-slate-300">
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-200">
              Account created! Check your email inbox and click the confirmation link, then sign in. Your business workspace will be set up automatically on first login.
            </p>
            <Link to="/login" className="block">
              <Button className="w-full">Go to Sign In</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="text-xs font-medium text-slate-300">Your Name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="Alex Rivera"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Business Name</label>
              <input
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="Purple Bee"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Business Type</label>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option>Cafe / Restaurant</option>
                <option>Clothing / Retail Store</option>
                <option>Beauty Salon / Spa</option>
                <option>Gym / Fitness Studio</option>
                <option>Events / Shopping Outlet</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="owner@mybusiness.com"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-300">Password (8+ characters)</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {error && (
              <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </p>
            )}

            <Button type="submit" disabled={loading} className="w-full py-2.5">
              {loading ? 'Creating workspace...' : 'Get Started Free'}
            </Button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-400 hover:text-indigo-300">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  )
}
