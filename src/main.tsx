import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import { routes } from './routes.tsx'
import { applyAppearance, followDevice, readAppearance } from './lib/appearance.ts'
import { unlockSoundOnFirstTap } from './lib/notify.ts'
import { AppProvider } from './state.tsx'

unlockSoundOnFirstTap()
// public/theme-init.js does this before first paint; this is the safety net if that file didn't run.
applyAppearance(readAppearance())
followDevice()
// Shows notifications (Android Chrome needs a service worker for that) and receives Web Push. No caching.
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')

const router = createBrowserRouter(routes)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <RouterProvider router={router} />
    </AppProvider>
  </StrictMode>,
)
