// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider, useApp } from '../state.tsx'
import RegoSearch from './RegoSearch.tsx'

afterEach(cleanup)

const state: AppState = {
  staff: STAFF,
  yards: [],
  sections: [],
  slots: [],
  blocks: [],
  cars: [{ rego: 'GBX123', make: 'Toyota RAV4', colour: 'White', yardId: null, slot: null, status: 'needs_groom' }],
  tasks: [],
  log: [],
  photos: [], goneCars: [], handovers: [], colours: [],
}

function open() {
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <p>elsewhere</p>
        <Wrapped />
      </MemoryRouter>
    </AppProvider>,
  )
}

function Wrapped() {
  const { me } = useApp()
  return me ? <RegoSearch me={me} /> : null
}

describe('Find a rego results', () => {
  it('stay open on a blur with no related target (iPhone), and close on a tap outside', async () => {
    open()
    const input = await screen.findByLabelText('Search the yards')
    await userEvent.type(input, 'gbx')
    expect(screen.getByRole('list', { name: 'Matching cars' })).toBeTruthy()
    // iOS Safari: tapping a result blurs the input with no related target before the click lands.
    fireEvent.blur(input, { relatedTarget: null })
    expect(screen.getByRole('list', { name: 'Matching cars' })).toBeTruthy()
    fireEvent.pointerDown(screen.getByText('elsewhere'))
    expect(screen.queryByRole('list', { name: 'Matching cars' })).toBeNull()
  })
})
