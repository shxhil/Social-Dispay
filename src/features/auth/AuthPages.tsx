import React, { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  CheckCircle2,
  Clock,
  LogOut,
  MailCheck,
  MonitorPlay,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle
} from 'lucide-react'
import { useAuth } from '../../app/AuthContext'
import { Badge, Button, Card } from '../../components/ui/UiPrimitives'
import {
  ADMIN_APPROVAL_EMAIL,
  decideApprovalToken,
  inspectApprovalToken,
  resendApprovalNotification,
  type InspectedApprovalToken
} from '../../lib/approvalService'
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
  const { login, isAuthenticated, approval, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }
  if (!authLoading && approval && approval.status !== 'approved') {
    return <Navigate to="/pending-approval" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const info = await login(username, password)
      if (info && info.status !== 'approved') {
        navigate('/pending-approval')
        return
      }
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
  const { register, isAuthenticated, approval, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!authLoading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }
  if (!authLoading && approval && approval.status !== 'approved') {
    return <Navigate to="/pending-approval" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await register({ username, password })
      navigate('/pending-approval')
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

        <div className="mb-5 rounded-xl border border-gold-400/25 bg-amethyst-950/60 p-3 text-xs leading-relaxed text-slate-300">
          New registrations require approval from{' '}
          <span className="font-semibold text-gold-300">{ADMIN_APPROVAL_EMAIL}</span> before dashboard access is unlocked.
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
            {loading ? 'Submitting request...' : 'Request Account'}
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

export function PendingApprovalPage() {
  const { approval, isAuthenticated, loading, refreshApprovalStatus, logout } = useAuth()
  const navigate = useNavigate()
  const [checking, setChecking] = useState(false)
  const [resending, setResending] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!loading && isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }
  if (!loading && !approval) {
    return <Navigate to="/login" replace />
  }

  const isRejected = approval?.status === 'rejected'

  const handleCheck = async () => {
    setError(null)
    setFeedback(null)
    setChecking(true)
    try {
      const latest = await refreshApprovalStatus()
      if (latest?.status === 'approved') {
        navigate('/app/overview')
      } else if (latest?.status === 'rejected') {
        setFeedback('Your registration request was declined by the administrator.')
      } else {
        setFeedback('Still awaiting approval from ' + ADMIN_APPROVAL_EMAIL + '.')
      }
    } catch (err) {
      setError((err as Error).message || 'Could not check status.')
    } finally {
      setChecking(false)
    }
  }

  const handleResend = async () => {
    setError(null)
    setFeedback(null)
    setResending(true)
    try {
      const res = await resendApprovalNotification()
      if (res.emailSent) {
        setFeedback(`Approval request email sent to ${res.adminEmail}.`)
      } else {
        setFeedback(
          res.emailError ||
            `Approval record is active, but automated email delivery is not configured yet.`
        )
      }
      await refreshApprovalStatus()
    } catch (err) {
      setError((err as Error).message || 'Could not resend notification.')
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <Card className="w-full max-w-lg p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
              {isRejected ? <ShieldAlert className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {isRejected ? 'Account Request Declined' : 'Awaiting Admin Approval'}
              </h1>
              <p className="text-xs text-slate-400">Account: @{approval?.username}</p>
            </div>
          </div>
          <Badge tone={isRejected ? 'rose' : 'gold'}>
            {isRejected ? 'Declined' : 'Pending'}
          </Badge>
        </div>

        <p className="text-sm leading-relaxed text-slate-300">
          {isRejected
            ? `Access to Social Display was declined by ${ADMIN_APPROVAL_EMAIL}. Please contact the administrator if you believe this was in error.`
            : `Your account is created and locked until ${ADMIN_APPROVAL_EMAIL} approves your request. Once approved, click Check Status below or sign back in to enter your dashboard.`}
        </p>

        {!isRejected && (
          <div className="mt-4 rounded-xl border border-gold-400/20 bg-slate-950/75 p-3.5 text-xs">
            <div className="flex items-center gap-2 font-medium text-gold-300">
              <MailCheck className="h-4 w-4 shrink-0" />
              <span>
                {approval?.emailDeliveryStatus === 'sent'
                  ? `Approval notification sent to ${ADMIN_APPROVAL_EMAIL}`
                  : approval?.emailDeliveryStatus === 'not_configured'
                    ? 'Awaiting email delivery configuration (RESEND_API_KEY)'
                    : approval?.emailDeliveryStatus === 'failed'
                      ? 'Automatic email notification could not be delivered'
                      : `Pending review by ${ADMIN_APPROVAL_EMAIL}`}
              </span>
            </div>
            {approval?.emailDeliveryError && (
              <p className="mt-1.5 text-[11px] text-slate-400">{approval.emailDeliveryError}</p>
            )}
          </div>
        )}

        {feedback && (
          <p className="mt-4 rounded-lg border border-gold-400/30 bg-gold-400/10 px-3 py-2 text-xs text-gold-200">
            {feedback}
          </p>
        )}

        {error && (
          <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          {!isRejected && (
            <>
              <Button onClick={() => void handleCheck()} disabled={checking} className="flex-1">
                <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking...' : 'Check Approval Status'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleResend()}
                disabled={resending}
              >
                <Send className="h-4 w-4" />
                {resending ? 'Sending...' : 'Resend Request'}
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            onClick={async () => {
              await logout()
              navigate('/login')
            }}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  )
}

export function ApprovalActionPage() {
  const [searchParams] = useSearchParams()
  const token = (searchParams.get('token') ?? '').trim()
  const suggestedDecision = searchParams.get('decision') === 'reject' ? 'reject' : 'approve'

  const [details, setDetails] = useState<InspectedApprovalToken | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null)
  const [doneStatus, setDoneStatus] = useState<'approved' | 'rejected' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setError('Missing approval token in link.')
      setLoading(false)
      return
    }

    let cancelled = false
    inspectApprovalToken(token)
      .then((res) => {
        if (!cancelled) {
          setDetails(res)
          if (res.status !== 'pending') {
            setDoneStatus(res.status)
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message || 'Invalid or expired approval link.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const handleDecision = async (decision: 'approve' | 'reject') => {
    setError(null)
    setSubmitting(decision)
    try {
      const res = await decideApprovalToken(token, decision)
      setDoneStatus(res.status === 'rejected' ? 'rejected' : 'approved')
    } catch (err) {
      setError((err as Error).message || 'Failed to record approval decision.')
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <Card className="w-full max-w-lg p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
            <MonitorPlay className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Admin Account Approval</h1>
            <p className="text-xs text-slate-400">Authorized Reviewer: {ADMIN_APPROVAL_EMAIL}</p>
          </div>
        </div>

        {loading && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-6 text-center text-sm text-slate-300">
            Verifying approval link...
          </div>
        )}

        {!loading && error && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
            <Link to="/login" className="inline-block text-xs font-medium text-gold-300 hover:text-gold-200">
              Go to Social Display Sign In →
            </Link>
          </div>
        )}

        {!loading && !error && details && !doneStatus && (
          <div className="space-y-5">
            <div className="rounded-xl border border-gold-400/20 bg-slate-950/75 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider text-slate-400">Applicant</span>
                <Badge tone="gold">Pending Review</Badge>
              </div>
              <p className="mt-2 text-lg font-bold text-white">@{details.username}</p>
              <p className="text-xs text-slate-400">Workspace: {details.businessName}</p>
              <p className="mt-2 text-xs text-slate-500">
                Requested: {new Date(details.requestedAt).toLocaleString()}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() => void handleDecision('approve')}
                disabled={submitting !== null}
                variant={suggestedDecision === 'approve' ? 'primary' : 'secondary'}
                className="flex-1 py-3"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting === 'approve' ? 'Approving...' : 'Approve Account'}
              </Button>
              <Button
                onClick={() => void handleDecision('reject')}
                disabled={submitting !== null}
                variant="danger"
                className="py-3"
              >
                <XCircle className="h-4 w-4" />
                {submitting === 'reject' ? 'Declining...' : 'Reject'}
              </Button>
            </div>
          </div>
        )}

        {!loading && doneStatus && details && (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-5 ${
                doneStatus === 'approved'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              <p className="text-base font-semibold">
                {doneStatus === 'approved'
                  ? `@${details.username} has been approved`
                  : `@${details.username} was declined`}
              </p>
              <p className="mt-1 text-xs opacity-90">
                {doneStatus === 'approved'
                  ? 'They can now sign in to Social Display and create displays.'
                  : 'Their account remains locked out of the application.'}
              </p>
            </div>

            <Link to="/login" className="inline-block text-xs font-medium text-gold-300 hover:text-gold-200">
              Return to Social Display →
            </Link>
          </div>
        )}
      </Card>
    </div>
  )
}
