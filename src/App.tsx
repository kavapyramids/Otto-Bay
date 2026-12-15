import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { AlertBanners } from './components/Alerts.tsx'
import Header from './components/Header.tsx'
import Tour from './components/Tour.tsx'
import { clearSessionEnded, markSessionEnded, sessionEnded } from './lib/sessionEnded.ts'
import { useApp } from './state.tsx'

/** The tab title for each address ("Office - Ottobay"); Home is just the name. */
const TITLES: Record<string, string> = {
  '/office': 'Office',
  '/groomer': 'My jobs',
  '/reports': 'Reports',
  '/yards': 'Map',
  '/yards/edit': 'Edit yards',
  '/history': 'History',
  '/staff': 'Staff',
  '/profile': 'Profile',
  '/profile/you': 'Profile',
  '/profile/settings': 'Settings',
  '/profile/feedback': 'Feedback',
  '/profile/about': 'About',
  '/reset-pin': 'Choose a new PIN',
}

export default function App() {
  const { me, error, clearError } = useApp()
  const { pathname, search, hash, state } = useLocation()
  // A line handed over by the sign-in screen (Forgot your password? saved), shown at the top of the first screen only.
  const notice = (state as { notice?: unknown } | null)?.notice
  // True once someone has been signed in on this screen. A person who signs out is not sent back to where they were.
  const [hadMe, setHadMe] = useState(false)
  if (me && !hadMe) setHadMe(true)
  // The same fact for a shared tablet that was reloaded since: kept in sessionStorage, cleared by the next sign-in.
  useEffect(() => {
    if (me) clearSessionEnded()
    else if (hadMe) markSessionEnded()
  }, [me, hadMe])
  const title = TITLES[pathname.replace(/\/+$/, '') || '/']
  useEffect(() => {
    document.title = title ? `${title} - Ottobay` : 'Ottobay'
  }, [title])
  // The Forgot PIN link's page is for people who can't sign in. (Its route is case-sensitive, so /Reset-Pin is not exempt.)
  if (!me && pathname !== '/' && pathname !== '/reset-pin') {
    const remember = !hadMe && !sessionEnded()
    return <Navigate to="/" replace state={remember ? { from: `${pathname}${search}${hash}` } : null} />
  }

  // The yard layout editor is a page of just editing: no header, tabs, tour or footer (it draws its own slim top bar).
  if (me && pathname.replace(/\/+$/, '') === '/yards/edit') {
    return (
      <main id="main" tabIndex={-1} className="outline-none">
        <Outlet />
      </main>
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold">
        Skip to content
      </a>
      <Header />
      {me && <AlertBanners />}
      {me && <Tour />}
      {error && (
        <div role="alert" className="app-error sticky top-0 z-40 flex items-start justify-between gap-3 bg-overdue-tint px-4 py-2 text-sm md:px-8">
          <span>{error}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss" className="grid min-h-11 min-w-11 shrink-0 place-items-center">
            <X className="size-5" aria-hidden />
          </button>
        </div>
      )}
      {typeof notice === 'string' && (
        <p role="status" className="px-4 pt-4 font-semibold text-free md:px-8">
          {notice}
        </p>
      )}
      <main id="main" tabIndex={-1} className="w-full flex-1 px-4 py-6 outline-none md:px-8">
        <Outlet />
      </main>
      {/* A spot for a floating "Send a job" button above the phone tab bar: the Office page portals its button into this. */}
      <div id="floating-action-slot" className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 sm:hidden" />
      <footer className="px-4 pt-6 pb-28 text-center text-sm text-ink-muted sm:pb-6">© 2026 KP Enterprise</footer>
    </div>
  )
}
