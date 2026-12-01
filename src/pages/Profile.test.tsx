// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import { ADMIN } from '../domain/fixtures.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Profile from './Profile.tsx'

afterEach(cleanup)

function backend(who: string): Backend {
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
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

describe('Profile for the admin', () => {
  it('has no work email, says who manages the login, and keeps Change PIN', async () => {
    show('karlos')
    expect(await screen.findByText('This login is managed by KP Enterprise. Change your PIN below.')).toBeTruthy()
    expect(screen.getByText('Admin (KP)')).toBeTruthy()
    expect(screen.queryByText('Work email')).toBeNull()
    expect(screen.queryByText(/Ask Tracy or RJ/)).toBeNull()
    expect(screen.queryByText(/Email me when/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Change PIN' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show me around' })).toBeNull()
  })
})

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

describe('Profile tour button', () => {
  it('Show me around starts the tour for staff', async () => {
    const heard = vi.fn()
    window.addEventListener('gb-tour', heard)
    show('eyad')
    fireEvent.click(await screen.findByRole('button', { name: 'Show me around' }))
    window.removeEventListener('gb-tour', heard)
    expect(heard).toHaveBeenCalledOnce()
  })
})
