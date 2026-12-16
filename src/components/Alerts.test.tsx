// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import { AlertsSetup } from './Alerts.tsx'

const push = vi.hoisted(() => ({ result: 'on' as 'on' | 'unavailable' | 'failed' }))
vi.mock('../lib/notify.ts', async (original) => ({ ...(await original<typeof import('../lib/notify.ts')>()), tryTurnOnPush: async () => push.result, needsHomeScreen: () => false }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(result: typeof push.result) {
  push.result = result
  vi.stubGlobal('Notification', Object.assign(class {}, { permission: 'granted' }))
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('eyad'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <AlertsSetup />
    </AppProvider>,
  )
}

describe('AlertsSetup push result', () => {
  it('says plainly when phone alerts could not be turned on, and never claims they are on', async () => {
    show('failed')
    expect((await screen.findByText(/couldn't be turned on here/)).textContent).toBe("Phone alerts couldn't be turned on here. Alerts still show while the app is open.")
    expect(screen.queryByText('Alerts are on for this device.')).toBeNull()
  })

  it('keeps the old wording when push is simply unavailable', async () => {
    show('unavailable')
    expect(await screen.findByText('Alerts are on in this browser.')).toBeTruthy()
  })

  it('says on for this device when push worked', async () => {
    show('on')
    expect(await screen.findByText('Alerts are on for this device.')).toBeTruthy()
  })
})
