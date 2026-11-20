import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import './index.css'
import App from './App.tsx'
import GroomerDashboard from './pages/GroomerDashboard.tsx'
import Home from './pages/Home.tsx'
import OfficeDashboard from './pages/OfficeDashboard.tsx'
import Reports from './pages/Reports.tsx'
import { AppProvider } from './state.tsx'

const router = createBrowserRouter([
  {
    path: '/',
    Component: App,
    children: [
      { index: true, Component: Home },
      { path: 'office', Component: OfficeDashboard },
      { path: 'groomer', Component: GroomerDashboard },
      { path: 'reports', Component: Reports },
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
