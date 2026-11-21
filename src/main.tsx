import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import App from './App.tsx'
import ChangePin from './pages/ChangePin.tsx'
import GroomerDashboard from './pages/GroomerDashboard.tsx'
import History from './pages/History.tsx'
import Home from './pages/Home.tsx'
import OfficeDashboard from './pages/OfficeDashboard.tsx'
import Reports from './pages/Reports.tsx'
import Staff from './pages/Staff.tsx'
import Yards from './pages/Yards.tsx'
import YardEditor from './pages/YardEditor.tsx'
import { unlockSoundOnFirstTap } from './lib/notify.ts'
import { AppProvider } from './state.tsx'

unlockSoundOnFirstTap()
// Shows notifications (Android Chrome needs a service worker for that) and receives Web Push. No caching.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')

const router = createBrowserRouter([
  {
    path: '/',
    Component: App,
    children: [
      { index: true, Component: Home },
      { path: 'office', Component: OfficeDashboard },
      { path: 'groomer', Component: GroomerDashboard },
      { path: 'reports', Component: Reports },
      { path: 'yards', Component: Yards },
      { path: 'yards/edit', Component: YardEditor },
      { path: 'history', Component: History },
      { path: 'staff', Component: Staff },
      { path: 'pin', Component: ChangePin },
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
