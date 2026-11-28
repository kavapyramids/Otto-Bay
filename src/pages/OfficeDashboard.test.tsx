// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import type { Task } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
import OfficeDashboard from './OfficeDashboard.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const job = (over: Partial<Task>): Task => ({
  id: 'x',
  type: 'Groom car',
  details: '',
  rego: null,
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
  ...over,
})

const tasks = [job({ id: 'q1', rego: 'GBA202' }), job({ id: 'p1', rego: 'GBX999', status: 'in_progress', startedAt: new Date().toISOString(), assignedTo: 'charlie' })]

function open(extra: Partial<DataStore> = {}, who = 'rj', staff = STAFF) {
  const state: AppState = { staff, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks, log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const store = { load: async () => state, subscribe: () => () => {}, demoMode: async () => true, ...extra } as unknown as DataStore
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

describe('Office confirmations', () => {
  it('Cancel job asks first', async () => {
    const cancelTask = vi.fn(async () => ({}) as AppState)
    open({ cancelTask })
    await userEvent.click(await screen.findByRole('button', { name: 'More for Groom car GBA202' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    expect(cancelTask).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep it as it is' }))
    expect(cancelTask).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'More for Groom car GBA202' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    const ask = screen.getByRole('group', { name: 'Are you sure?' })
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel job' }))
    expect(cancelTask).toHaveBeenCalledWith('rj', 'q1')
  })

  it('Put back in queue and Give to another groomer ask first, and the select does nothing on its own', async () => {
    const releaseTask = vi.fn(async () => ({}) as AppState)
    open({ releaseTask })
    await userEvent.click(await screen.findByRole('button', { name: 'Put back in queue' }))
    expect(releaseTask).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep it as it is' }))
    await userEvent.selectOptions(screen.getByLabelText('Give Groom car GBX999 to another groomer'), 'eyad')
    expect(releaseTask).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Give to Eyad' }))
    expect(releaseTask).toHaveBeenCalledWith('rj', 'p1', 'eyad')
  })
})

describe('Reset demo data on a live board', () => {
  it("shows the server's refusal plainly in the banner", async () => {
    vi.stubGlobal('confirm', () => true)
    open({ reset: async () => Promise.reject(new Error('Demo reset is off on this board.')) })
    await userEvent.click(await screen.findByRole('button', { name: 'Reset demo data' }))
    const banner = await screen.findByText('Demo reset is off on this board.')
    expect(banner.closest('[role="alert"]')).toBeTruthy()
  })

  it('hides the button when the database says demo mode is off', async () => {
    const demoMode = vi.fn(async () => false)
    open({ demoMode })
    await screen.findByRole('button', { name: 'More for Groom car GBA202' })
    await waitFor(() => expect(demoMode).toHaveBeenCalledWith('rj'))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).toBeNull()
  })
})

describe('the admin on the Office page', () => {
  const withAdmin = [...STAFF, ADMIN]

  it('gets Reset demo data like RJ, and a branch manager does not', async () => {
    open({}, 'karlos', withAdmin)
    expect(await screen.findByRole('button', { name: 'Reset demo data' })).toBeTruthy()
    cleanup()
    const demoMode = vi.fn(async () => true)
    open({ demoMode }, 'tracy', withAdmin)
    await screen.findByRole('button', { name: 'More for Groom car GBA202' })
    expect(demoMode).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).toBeNull()
  })

  it('has the six tabs, in order, and no board column of its own', async () => {
    open({}, 'karlos', withAdmin)
    await screen.findByRole('button', { name: 'Reset demo data' })
    const tabs = within(screen.getByRole('navigation', { name: 'Dashboards' })).getAllByRole('link')
    expect(tabs.map((t) => t.textContent)).toEqual(['My jobs', 'Map', 'Calendar', 'Office', 'Reports', 'Staff'])
    expect(screen.queryByRole('region', { name: /Karlos/ })).toBeNull()
  })

  it('a manager sees no admin in the For picker', async () => {
    open({}, 'tracy', withAdmin)
    await userEvent.click(await screen.findByRole('button', { name: 'Send a job' }))
    expect(screen.queryByRole('radio', { name: /Karlos/ })).toBeNull()
    expect(screen.getByRole('radio', { name: /^Eyad/ })).toBeTruthy()
  })
})

describe('the page frame', () => {
  it('has a skip link to main, a main landmark and a tab title', async () => {
    open()
    expect((await screen.findByRole('link', { name: 'Skip to content' })).getAttribute('href')).toBe('#main')
    expect(screen.getByRole('main').id).toBe('main')
    expect(document.title).toBe('Office - Ottobay')
  })
})

describe('Office confirm buttons while saving', () => {
  it('Cancel job confirm says Saving… and is off until the write ends', async () => {
    open({ cancelTask: () => new Promise(() => {}) })
    await userEvent.click(await screen.findByRole('button', { name: 'More for Groom car GBA202' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    const ask = screen.getByRole('group', { name: 'Are you sure?' })
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel job' }))
    expect((await within(ask).findByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})