// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import type { Task } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
import OfficeDashboard from './OfficeDashboard.tsx'

afterEach(cleanup)

const queued: Task = {
  id: 'q1',
  type: 'Groom car',
  details: '',
  rego: 'GBA202',
  priority: 'medium',
  startBy: null,
  doneBy: null,
  createdBy: 'rosie',
  createdAt: new Date().toISOString(),
  status: 'queued',
  startedAt: null,
  finishedAt: null,
  finishNote: null,
  flagged: false,
  editedAt: null,
  assignedTo: 'eyad',
  scheduledFor: null,
}

function open(extra: Partial<DataStore>) {
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [queued], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  const store = { load: async () => state, subscribe: () => () => {}, ...extra } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={['/office']}>
        <Routes>
          <Route element={<App />}>
            <Route path="/office" element={<OfficeDashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  )
}

describe('Send a job when the board could not reload (Phase 11)', () => {
  it('closes the form as for a success, so a second tap cannot make a duplicate job', async () => {
    const createTask = vi.fn(async () => Promise.reject(new SavedNotRefreshed({ taskId: 'new-1' })))
    open({ createTask })
    await userEvent.click((await screen.findAllByRole('button', { name: /Send a job/ }))[0]!)
    await userEvent.click(await screen.findByRole('button', { name: /^Send to / }))
    await waitFor(() => expect(createTask).toHaveBeenCalledOnce())
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Send to / })).toBeNull())
    await waitFor(() => expect(document.body.textContent).toContain('Sent. The board will catch up'))
  })
})

describe('focus around the Are you sure? question', () => {
  it('starts on the first button, and Keep puts focus back on Cancel job in the pop-up', async () => {
    open({})
    await userEvent.click(await screen.findByRole('button', { name: /^Groom car GBA202, show details/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel job' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep it as it is' }))
    expect(document.activeElement?.id).toBe('popup-cancel')
  })
})
