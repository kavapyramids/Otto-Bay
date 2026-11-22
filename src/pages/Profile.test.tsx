// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Profile from './Profile.tsx'

afterEach(cleanup)

function backend(who: string): Backend {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, signOut: async () => {} }
  const store = { load: async () => state, subscribe: () => () => {}, myProfile: async () => ({ workEmail: null, emailReadyAlerts: false }) } as unknown as DataStore
  return { source: 'supabase', store, auth }
}

const show = (who: string) =>
  render(
    <AppProvider backend={backend(who)}>
      <MemoryRouter>
        <Profile />
      </MemoryRouter>
    </AppProvider>,
  )

describe('Profile work email note', () => {
  it('a branch manager is told to ask RJ', async () => {
    show('tracy')
    expect((await screen.findByText(/No work email yet/)).textContent).toBe('No work email yet. Ask RJ.')
  })

  it('everyone else can ask Tracy or RJ', async () => {
    show('rosie')
    expect((await screen.findByText(/No work email yet/)).textContent).toBe('No work email yet. Ask Tracy or RJ.')
  })
})
