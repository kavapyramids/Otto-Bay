import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router'
import type { Auth, Backend } from './data/backend.ts'
import { STAFF } from './data/seed.ts'
import type { AppState, DataStore } from './data/store.ts'
import { routes } from './routes.tsx'
import { AppProvider } from './state.tsx'
import { DEFAULT_ALERT_SETTINGS } from '../supabase/functions/_shared/alertRules.ts'

/**
 * Test helper: the app's real route table on a fake pick-a-person backend. `who` is signed in at the start (null: nobody).
 * `signInAs` and `signOut` stand in for the picker and the Sign out button.
 */
export function renderApp(entry: InitialEntry, who: string | null = null) {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  let tell: (id: string | null) => void = () => {}
  const auth = {
    kind: 'pick',
    watch: (cb: (id: string | null) => void) => ((tell = cb), cb(who), () => {}),
    signIn: async (id: string) => tell(id),
    signInList: async () => STAFF.filter((s) => ['rosie', 'eyad'].includes(s.id)).map((s) => ({ id: s.id, name: s.name, role: s.role })),
    signOut: async () => tell(null),
  } as unknown as Auth
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    myProfile: async () => ({ workEmail: null, emailReadyAlerts: false, alerts: DEFAULT_ALERT_SETTINGS }),
    carColumns: async () => null,
    carNotesLatest: async () => [],
    carPanelLatest: async () => [],
    canReadFeedback: async () => false,
    myFeedback: async () => [],
  } as unknown as DataStore
  const backend: Backend = { source: 'demo', store, auth }
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  const view = render(
    <AppProvider backend={backend}>
      <RouterProvider router={router} />
    </AppProvider>,
  )
  const where = () => router.state.location.pathname + router.state.location.search + router.state.location.hash
  return { ...view, router, where, signInAs: (id: string) => act(() => tell(id)), signOut: () => act(() => tell(null)) }
}
