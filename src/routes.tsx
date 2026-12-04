import App from './App.tsx'
import Calendar from './pages/Calendar.tsx'
import ErrorScreen from './components/ErrorScreen.tsx'
import FeedbackInbox from './pages/FeedbackInbox.tsx'
import GroomerDashboard from './pages/GroomerDashboard.tsx'
import History from './pages/History.tsx'
import Home from './pages/Home.tsx'
import OfficeDashboard from './pages/OfficeDashboard.tsx'
import Reports from './pages/Reports.tsx'
import ResetPin from './pages/ResetPin.tsx'
import Staff from './pages/Staff.tsx'
import YardEditor from './pages/YardEditor.tsx'
import Yards from './pages/Yards.tsx'
import { Navigate, type RouteObject } from 'react-router'
import { profileRoute } from './pages/profile/routes.tsx'

/** Every address in the app (the router in main.tsx, and the tests, use this one table). */
export const routes: RouteObject[] = [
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
      { path: 'feedback', element: <Navigate to="/profile/feedback" replace /> },
      { path: 'feedback/inbox', Component: FeedbackInbox },
      profileRoute,
      // Case-sensitive, like the sign-in exemption in App.tsx: /Reset-Pin is just an unknown address.
      { path: 'reset-pin', Component: ResetPin, caseSensitive: true },
      // Setup codes are gone (Phase 27): an old /setup link goes to the sign-in screen.
      { path: 'setup', element: <Navigate to="/" replace /> },
      { path: 'pin', element: <Navigate to="/profile#change-pin" replace /> },
      // Any other address goes to the start (which sends a signed-in person to their dashboard).
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
