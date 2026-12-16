import App from './App.tsx'
import { CarPanelProvider } from './components/CarPanelHost.tsx'
import Calendar from './pages/Calendar.tsx'
import Cars from './pages/Cars.tsx'
import ErrorScreen from './components/ErrorScreen.tsx'
import FeedbackInbox from './pages/FeedbackInbox.tsx'
import GroomerDashboard from './pages/GroomerDashboard.tsx'
import History from './pages/History.tsx'
import Home from './pages/Home.tsx'
import OfficeDashboard from './pages/OfficeDashboard.tsx'
import Reports from './pages/Reports.tsx'
import Staff from './pages/Staff.tsx'
import YardEditor from './pages/YardEditor.tsx'
import Yards from './pages/Yards.tsx'
import { Navigate, type RouteObject } from 'react-router'
import { isWorker } from './domain/permissions.ts'
import { useApp } from './state.tsx'
import { profileRoute } from './pages/profile/routes.tsx'

/** Office is for the office roles; a groomer's or mechanic's page is My jobs, so one who opens /office is sent there (Phase 35). */
function OfficeOrJobs() {
  const { me } = useApp()
  return me && isWorker(me) ? <Navigate to="/groomer" replace /> : <OfficeDashboard />
}

/** The app, with any car's panel able to open over any page (Phase 38). */
function AppWithPanel() {
  return (
    <CarPanelProvider>
      <App />
    </CarPanelProvider>
  )
}

/** Every address in the app (the router in main.tsx, and the tests, use this one table). */
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppWithPanel,
    ErrorBoundary: ErrorScreen,
    children: [
      { index: true, Component: Home },
      { path: 'office', Component: OfficeOrJobs },
      { path: 'groomer', Component: GroomerDashboard },
      { path: 'calendar', Component: Calendar },
      { path: 'cars', Component: Cars },
      { path: 'reports', Component: Reports },
      { path: 'yards', Component: Yards },
      { path: 'yards/edit', Component: YardEditor },
      { path: 'history', Component: History },
      { path: 'staff', Component: Staff },
      { path: 'feedback', element: <Navigate to="/profile/feedback" replace /> },
      { path: 'feedback/inbox', Component: FeedbackInbox },
      profileRoute,
      // The old Forgot PIN links and setup codes are gone (Phase 34; the setup screen since Phase 27): an old /reset-pin
      // or /setup link goes to the start.
      { path: 'reset-pin', element: <Navigate to="/" replace /> },
      { path: 'setup', element: <Navigate to="/" replace /> },
      { path: 'pin', element: <Navigate to="/profile#change-pin" replace /> },
      // Any other address goes to the start (which sends a signed-in person to their dashboard).
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
