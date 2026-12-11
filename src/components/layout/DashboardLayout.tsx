import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  Building2,
  Film,
  Instagram,
  LayoutDashboard,
  ListVideo,
  LogOut,
  Menu,
  MonitorPlay,
  Settings,
  ShieldCheck,
  Tv,
  X
} from 'lucide-react'
import { useAuth } from '../../app/AuthContext'

const NAV_ITEMS = [
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/media', label: 'Content Library', icon: Film },
  { to: '/app/playlists', label: 'Playlists', icon: ListVideo },
  { to: '/app/displays', label: 'Displays', icon: Tv },
  { to: '/app/social', label: 'Social Accounts', icon: Instagram },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/app/settings', label: 'Settings', icon: Settings }
]

export function DashboardLayout() {
  const { session, switchBusiness, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const navItems = session?.isPlatformAdmin
    ? [...NAV_ITEMS, { to: '/app/approvals', label: 'Approvals', icon: ShieldCheck }]
    : NAV_ITEMS

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="flex min-h-screen bg-transparent text-slate-100">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-gold-400/15 bg-slate-900/90 backdrop-blur-xl transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-gold-400/15 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-metallic text-[#150724] shadow-md shadow-gold-950/60">
              <MonitorPlay className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight text-white">Social Display</span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-gold-300">
                Signage Cloud
              </span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-gradient-to-r from-gold-400/20 via-amethyst-700/30 to-transparent text-gold-200 border border-gold-400/35 shadow-sm shadow-gold-950/40'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-gold-100'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-gold-400/15 p-4">
          <div className="rounded-xl border border-gold-400/15 bg-slate-950/65 p-3">
            <p className="text-xs font-medium text-slate-200">{session?.fullName}</p>
            <p className="truncate text-[11px] text-slate-400">{session?.email}</p>
            <button
              onClick={() => void handleLogout()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-gold-400/20 bg-slate-900 py-1.5 text-xs font-medium text-slate-300 hover:border-gold-400/40 hover:bg-slate-800 hover:text-gold-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-gold-400/15 bg-slate-950/80 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-gold-400/20 bg-slate-900/90 px-3 py-1.5">
              <Building2 className="h-4 w-4 text-gold-400" />
              <select
                value={session?.activeBusinessId ?? ''}
                onChange={(e) => void switchBusiness(e.target.value)}
                className="bg-transparent text-sm font-medium text-slate-100 focus:outline-none"
                aria-label="Active business"
              >
                {session?.businesses.map((b) => (
                  <option key={b.businessId} value={b.businessId} className="bg-slate-900 text-slate-100">
                    {b.name} ({b.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Free Cloud Ready
            </span>
            <button
              onClick={() => navigate('/app/overview')}
              className="rounded-xl border border-gold-400/20 bg-slate-900/90 p-2 text-slate-400 hover:border-gold-400/40 hover:text-gold-200"
              title="Recent activity"
            >
              <Bell className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
