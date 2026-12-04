// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { AppProvider } from '../state.tsx'
import GroomersPanel from './GroomersPanel.tsx'

afterEach(cleanup)

function renderAs(who: string, store: Partial<DataStore> = {}, staff = STAFF) {
  const state: AppState = { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const backend: Backend = { source: 'supabase', auth, store: { load: async () => state, subscribe: () => () => {}, ...store } as unknown as DataStore }
  return render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <GroomersPanel />
      </MemoryRouter>
    </AppProvider>,
  )
}

describe('GroomersPanel', () => {
  it('lists each active groomer with their status and hides one after a confirm', async () => {
    const setStaffActive = vi.fn(async () => ({}) as AppState)
    renderAs('tracy', { setStaffActive })
    expect(await screen.findByText('Eyad: free')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Hide Eyad' }))
    expect(setStaffActive).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(setStaffActive).toHaveBeenCalledWith('tracy', 'eyad', false)
  })

  it('shows the add form with the role fixed to groomer', async () => {
    renderAs('rj')
    expect(await screen.findByText('Add a groomer')).toBeTruthy()
    expect(screen.queryByLabelText('Role')).toBeNull()
  })

  it('never lists the KP admin, though it works jobs (Phase 13)', async () => {
    renderAs('tracy', {}, [...STAFF, ADMIN])
    expect(await screen.findByText('Eyad: free')).toBeTruthy()
    expect(screen.queryByText(/Karlos/)).toBeNull()
  })

  it('renders nothing for anyone who cannot manage staff', async () => {
    const { container } = renderAs('rosie')
    await new Promise((r) => setTimeout(r, 20))
    expect(container.textContent).toBe('')
  })
})

describe('GroomersPanel while hiding', () => {
  it('the confirm button says Saving… and is off until the write ends', async () => {
    renderAs('tracy', { setStaffActive: () => new Promise(() => {}) })
    await userEvent.click(await screen.findByRole('button', { name: 'Hide Eyad' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hide' }))
    const saving = await screen.findAllByRole('button', { name: 'Saving…' })
    expect(saving.length).toBeGreaterThan(0)
    expect(saving.every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull()
  })
})