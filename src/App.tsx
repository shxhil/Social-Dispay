import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './app/AuthContext'
import { DashboardLayout } from './components/layout/DashboardLayout'
import { ApprovalsAdminPage } from './features/auth/ApprovalsAdminPage'
import {
  ApprovalActionPage,
  LoginPage,
  PendingApprovalPage,
  RegisterPage
} from './features/auth/AuthPages'
import { OverviewPage } from './features/overview/OverviewPage'
import { MediaLibraryPage } from './features/media/MediaLibraryPage'
import { PlaylistsPage } from './features/playlists/PlaylistsPage'
import { DisplaysPage } from './features/displays/DisplaysPage'
import { SocialAccountsPage } from './features/social/SocialAccountsPage'
import { AnalyticsPage } from './features/analytics/AnalyticsPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { DisplayPlayerPage } from './features/player/DisplayPlayerPage'
import { readLastPairedDisplayCode } from './lib/offlineMediaCache'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000
    }
  }
})

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, approval, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading workspace...
      </div>
    )
  }
  if (approval && approval.status !== 'approved') {
    return <Navigate to="/pending-approval" replace />
  }
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

function RootRedirect() {
  const { isAuthenticated, approval, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading workspace...
      </div>
    )
  }
  if (approval && approval.status !== 'approved') {
    return <Navigate to="/pending-approval" replace />
  }
  if (isAuthenticated) {
    return <Navigate to="/app/overview" replace />
  }
  const pairedCode = readLastPairedDisplayCode()
  if (pairedCode) {
    return <Navigate to={`/display/${pairedCode}`} replace />
  }
  return <Navigate to="/login" replace />
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/pending-approval" element={<PendingApprovalPage />} />
            <Route path="/approval-action" element={<ApprovalActionPage />} />

            {/* Dedicated Standalone Display Player Route */}
            <Route path="/display/:deviceCode" element={<DisplayPlayerPage />} />

            {/* Administrative Dashboard */}
            <Route
              path="/app"
              element={
                <RequireAuth>
                  <DashboardLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="overview" replace />} />
              <Route path="overview" element={<OverviewPage />} />
              <Route path="media" element={<MediaLibraryPage />} />
              <Route path="playlists" element={<PlaylistsPage />} />
              <Route path="displays" element={<DisplaysPage />} />
              <Route path="social" element={<SocialAccountsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="approvals" element={<ApprovalsAdminPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
