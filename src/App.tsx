import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './app/AuthContext'
import { DashboardLayout } from './components/layout/DashboardLayout'
import { LoginPage, RegisterPage } from './features/auth/AuthPages'
import { OverviewPage } from './features/overview/OverviewPage'
import { MediaLibraryPage } from './features/media/MediaLibraryPage'
import { PlaylistsPage } from './features/playlists/PlaylistsPage'
import { DisplaysPage } from './features/displays/DisplaysPage'
import { SocialAccountsPage } from './features/social/SocialAccountsPage'
import { AnalyticsPage } from './features/analytics/AnalyticsPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { DisplayPlayerPage } from './features/player/DisplayPlayerPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000
    }
  }
})

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading workspace...
      </div>
    )
  }
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />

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
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/app/overview" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
