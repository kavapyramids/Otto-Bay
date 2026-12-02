import type { RouteObject } from 'react-router'
import AboutPage from './AboutPage.tsx'
import FeedbackPage from './FeedbackPage.tsx'
import ProfileLayout, { ProfileIndex, ProfileYou } from './ProfileLayout.tsx'
import SettingsPage from './SettingsPage.tsx'

/** /profile and the pages under it (shared by the app's router and the tests). */
export const profileRoute: RouteObject = {
  path: 'profile',
  Component: ProfileLayout,
  children: [
    { index: true, Component: ProfileIndex },
    { path: 'you', Component: ProfileYou },
    { path: 'settings', Component: SettingsPage },
    { path: 'feedback', Component: FeedbackPage },
    { path: 'about', Component: AboutPage },
  ],
}
