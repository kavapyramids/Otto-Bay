import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import App from './App.tsx'
import Calendar from './pages/Calendar.tsx'
import Feedback from './pages/Feedback.tsx'
import FeedbackInbox from './pages/FeedbackInbox.tsx'
import ErrorScreen from './components/ErrorScreen.tsx'
import GroomerDashboard from './pages/GroomerDashboard.tsx'
import History from './pages/History.tsx'
import Home from './pages/Home.tsx'
import OfficeDashboard from './pages/OfficeDashboard.tsx'
import Profile from './pages/Profile.tsx'
import Reports from './pages/Reports.tsx'
import ResetPin from './pages/ResetPin.tsx'
import Staff from './pages/Staff.tsx'
import Yards from './pages/Yards.tsx'
import YardEditor from './pages/YardEditor.tsx'
import { applyAppearance, followDevice, readAppearance } from './lib/appearance.ts'
import { unlockSoundOnFirstTap } from './lib/notify.ts'
import { AppProvider } from './state.tsx'

unlockSoundOnFirstTap()
// public/theme-init.js does this before first paint; this is the safety net if that file didn't run.
applyAppearance(readAppearance())
followDevice()
// Shows notifications (Android Chrome needs a service worker for that) and receives Web Push. No caching.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')

const router = createBrowserRouter([
  {
    path: '/',
    Component: App,
    ErrorBoundary: ErrorScreen,
    children: [
      { index: true, Component: Home },
      { path: 'office', Component: OfficeDashboard },
      { path: 'groomer', Component: GroomerDashboard },
      { path: 'calendar', Component: Calendar },
      { path: 'reports', Component: Reports },
      { path: 'yards', Component: Yards },
      { path: 'yards/edit', Component: YardEditor },
      { path: 'history', Component: History },
      { path: 'staff', Component: Staff },
      { path: 'feedback', Component: Feedback },
      { path: 'feedback/inbox', Component: FeedbackInbox },
      { path: 'profile', Component: Profile },
      { path: 'reset-pin', Component: ResetPin },
      { path: 'pin', element: <Navigate to="/profile#change-pin" replace /> },
      // Any other address goes to the start (which sends a signed-in person to their dashboard).
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <RouterProvider router={router} />
    </AppProvider>
  </StrictMode>,
)
