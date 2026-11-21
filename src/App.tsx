import { X } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { AlertBanners, AlertsSetup } from './components/Alerts.tsx'
import RegoSearch from './components/RegoSearch.tsx'
import { can, canManageStaff } from './domain/permissions.ts'
import { useApp } from './state.tsx'

const tab = ({ isActive }: { isActive: boolean }) =>
  `-mb-px border-b-2 px-3 py-2 font-display text-base font-semibold ${
    isActive ? 'border-red text-ink' : 'border-transparent text-ink-muted hover:text-ink'
  }`

export default function App() {
  const { me, authKind, signOut, error, clearError } = useApp()
  const { pathname } = useLocation()
  if (!me && pathname !== '/') return <Navigate to="/" replace />

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface px-4 md:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3">
          <Link to="/" className="flex items-center gap-3">
            <picture>
              <source srcSet="/brand/groomers-bay-logo-reversed.svg" media="(prefers-color-scheme: dark)" />
              <img src="/brand/groomers-bay-logo.svg" alt="Groomers Bay" width={150} height={29} />
            </picture>
            <span className="text-sm text-ink-muted">Miles Toyota CBD</span>
          </Link>
          {me && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <AlertsSetup />
              <p className="text-sm text-ink-muted">
                Signed in as <span className="font-semibold text-ink">{me.name}</span>
                {authKind === 'pin' && (
                  <>
                    {' · '}
                    <Link to="/pin" className="underline hover:text-ink">
                      Change PIN
                    </Link>
                  </>
                )}
                {' · '}
                <button type="button" onClick={() => void signOut()} className="underline hover:text-ink">
                  {authKind === 'pin' ? 'Sign out' : 'Switch person'}
                </button>
              </p>
            </div>
          )}
        </div>
        {me && (
          <div className="mx-auto mt-2 flex max-w-6xl flex-wrap items-end gap-x-4">
            <nav aria-label="Dashboards" className="flex flex-wrap gap-1">
              <NavLink to="/office" className={tab}>
                Office
              </NavLink>
              <NavLink to="/groomer" className={tab}>
                Groomer
              </NavLink>
              <NavLink to="/history" className={tab}>
                History
              </NavLink>
              {can(me, 'viewReports') && (
                <NavLink to="/reports" className={tab}>
                  Reports
                </NavLink>
              )}
              {canManageStaff(me) && (
                <NavLink to="/staff" className={tab}>
                  Staff
                </NavLink>
              )}
            </nav>
            <RegoSearch me={me} />
          </div>
        )}
      </header>
      {me && <AlertBanners />}
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 bg-overdue-tint px-4 py-2 text-sm md:px-8">
          <span>{error}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss">
            <X className="size-5" aria-hidden />
          </button>
        </div>
      )}
      <main className="w-full flex-1 px-4 py-6 md:px-8">
        <Outlet />
      </main>
      <footer className="py-6 text-center text-sm text-ink-muted">© 2026 KP Enterprise</footer>
    </div>
  )
}
