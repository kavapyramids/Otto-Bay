import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, COLOURS, SECTIONS, SLOTS, STAFF, STOCK_CARS, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'

/** happy-dom has no modal dialogs: showModal just opens it, and close() fires the close event like the browser does. */
export function fakeDialogs() {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
  window.HTMLElement.prototype.scrollIntoView = () => {}
}

/** The board the made-up store starts with, for a write that answers with the state unchanged. */
export const BASE_STATE: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: [...CARS, ...STOCK_CARS], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: COLOURS }

/** Renders `ui` as `who` against a made-up store whose writes are the ones in `store` (each returns the state, unchanged unless it says). */
export function renderAs(ui: ReactNode, who: string, store: Partial<DataStore> = {}, entry = '/yards?yard=moorhouse') {
  const state = BASE_STATE
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  const full = { load: async () => state, subscribe: () => () => {}, ...store } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store: full, auth }
  return render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[entry]}>{ui}</MemoryRouter>
    </AppProvider>,
  )
}
