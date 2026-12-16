// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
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
  const state: AppState = { staff, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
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

describe('Office confirmations', () => {
  it('Cancel job asks first', async () => {
    const cancelTask = vi.fn(async () => ({}) as AppState)
    open({ cancelTask })
    await userEvent.click(await screen.findByRole('button', { name: 'Groom car GBA202, show details' }))
    const popup = screen.getByRole('dialog', { name: 'Groom car' })
    await userEvent.click(within(popup).getByRole('button', { name: 'Cancel job' }))
    expect(cancelTask).not.toHaveBeenCalled()
    await userEvent.click(within(popup).getByRole('button', { name: 'Keep it as it is' }))
    expect(cancelTask).not.toHaveBeenCalled()
    await userEvent.click(within(popup).getByRole('button', { name: 'Cancel job' }))
    const ask = within(popup).getByRole('group', { name: 'Are you sure?' })
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel job' }))
    expect(cancelTask).toHaveBeenCalledWith('rj', 'q1')
  })

  it('Put back in queue asks first, then puts the job back in the same queue', async () => {
    const releaseTask = vi.fn(async () => ({}) as AppState)
    open({ releaseTask })
    await userEvent.click(await screen.findByRole('button', { name: 'Put back in queue' }))
    expect(releaseTask).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep it as it is' }))
    expect(screen.queryByLabelText(/to another groomer/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Put back in queue' }))
    await userEvent.click(screen.getByRole('button', { name: 'Put back in queue' }))
    expect(releaseTask).toHaveBeenCalledWith('rj', 'p1', 'charlie')
  })
})

describe('Reset demo data is only in the demo build', () => {
  it('a live board (a store with no reset) has no Reset demo data button, even for RJ', async () => {
    open()
    await screen.findByRole('button', { name: 'Groom car GBA202, show details' })
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).toBeNull()
  })

  it("the demo store's reset runs after RJ confirms, and a refusal shows plainly in the banner", async () => {
    vi.stubGlobal('confirm', () => true)
    const reset = vi.fn(async () => Promise.reject(new Error('You are not allowed to do that.')))
    open({ reset })
    await userEvent.click(await screen.findByRole('button', { name: 'Reset demo data' }))
    expect(reset).toHaveBeenCalledWith('rj')
    const banner = await screen.findByText('You are not allowed to do that.')
    expect(banner.closest('[role="alert"]')).toBeTruthy()
  })
})

describe('the admin on the Office page', () => {
  const withAdmin = [...STAFF, ADMIN]

  it('gets Reset demo data like RJ in the demo build, and a branch manager does not', async () => {
    const reset = vi.fn(async () => ({}) as AppState)
    open({ reset }, 'karlos', withAdmin)
    expect(await screen.findByRole('button', { name: 'Reset demo data' })).toBeTruthy()
    cleanup()
    open({ reset }, 'tracy', withAdmin)
    await screen.findByRole('button', { name: 'Groom car GBA202, show details' })
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).toBeNull()
  })

  it('has the six tabs, in order, and no board column of its own', async () => {
    open({ reset: async () => ({}) as AppState }, 'karlos', withAdmin)
    await screen.findByRole('button', { name: 'Reset demo data' })
    const tabs = within(screen.getByRole('navigation', { name: 'Dashboards' })).getAllByRole('link')
    expect(tabs.map((t) => t.textContent)).toEqual(['Office', 'My jobs', 'Map', 'Cars', 'Calendar', 'Reports', 'Staff'])
    expect(screen.queryByRole('region', { name: /Karlos/ })).toBeNull()
  })

  it('a manager sees no admin in the For picker', async () => {
    open({}, 'tracy', withAdmin)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Send a job' }))[0]!)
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
    await userEvent.click(await screen.findByRole('button', { name: 'Groom car GBA202, show details' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel job' }))
    const ask = screen.getByRole('group', { name: 'Are you sure?' })
    await userEvent.click(within(ask).getByRole('button', { name: 'Cancel job' }))
    expect((await within(ask).findByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
describe('the job pop-up (Phase 31)', () => {
  it('a waiting card has no priority, Edit or More buttons of its own, and shows no asker', async () => {
    open()
    const card = await screen.findByRole('article', { name: 'Groom car GBA202' })
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['Groom car GBA202, show details'])
    expect(within(card).queryByRole('group', { name: /Set priority/ })).toBeNull()
    expect(within(card).queryByText('Rosie')).toBeNull()
    // The location is plain text: the rego plate is the card's only link.
    expect(within(card).getAllByRole('link').map((l) => l.textContent)).toEqual(['GBA202'])
  })

  it('tapping the card opens the details with Go to yard, and the priority, Edit and Cancel job that were on the card', async () => {
    const updateTask = vi.fn(async () => ({ staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }) as AppState)
    open({ updateTask })
    await userEvent.click(await screen.findByRole('button', { name: 'Groom car GBA202, show details' }))
    const popup = screen.getByRole('dialog', { name: 'Groom car' })
    expect(within(popup).getByRole('link', { name: 'Go to yard' }).getAttribute('href')).toBe('/yards?car=GBA202')
    expect(within(popup).getByText('Asked by')).toBeTruthy()
    expect(within(popup).getByText(/^Rosie, /)).toBeTruthy()
    expect(within(popup).getByText('For')).toBeTruthy()
    expect(within(popup).getByRole('button', { name: 'Edit' })).toBeTruthy()
    expect(within(popup).getByRole('button', { name: 'Cancel job' })).toBeTruthy()
    await userEvent.click(within(within(popup).getByRole('group', { name: 'Set priority for Groom car GBA202' })).getByRole('button', { name: 'High' }))
    expect(updateTask).toHaveBeenCalledWith('rj', 'q1', expect.objectContaining({ priority: 'high' }), null)
  })

  it('Edit in the pop-up opens the change-job form in its place', async () => {
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Groom car GBA202, show details' }))
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Groom car' })).getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('form', { name: 'Change this job' })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Groom car' })).toBeNull()
  })

  it('the rego plate goes to the map on its own, without opening the pop-up', async () => {
    open()
    const card = await screen.findByRole('article', { name: 'Groom car GBA202' })
    await userEvent.click(within(card).getByRole('link', { name: 'GBA202' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a salesperson who did not ask for the job sees its details but no priority, Edit or Cancel job', async () => {
    open({}, 'martin')
    await userEvent.click(await screen.findByRole('button', { name: 'Groom car GBA202, show details' }))
    const popup = screen.getByRole('dialog', { name: 'Groom car' })
    expect(within(popup).queryByRole('group', { name: /Set priority/ })).toBeNull()
    expect(within(popup).queryByRole('button', { name: 'Cancel job' })).toBeNull()
    await userEvent.click(within(popup).getByRole('button', { name: 'Edit' }))
    const form = screen.getByRole('form', { name: 'Change this job' })
    expect(form.textContent).toContain('This job is paused')
    expect(within(form).getByRole('radio', { name: /Charlie/ }).closest('fieldset')!.disabled).toBe(true)
    expect((form.querySelector('input[name="day"]') as HTMLInputElement).disabled).toBe(true)
  })
})

describe('the Phase 32 look', () => {
  it("each groomer has a day bar, the job they are on sits first under Now, and flagged jobs are under Needs a look", async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener: () => {}, removeEventListener: () => {} }))
    open()
    const charlie = await screen.findByRole('region', { name: 'Charlie' })
    expect(within(charlie).getByRole('img', { name: "Charlie's day: 1 on the go" })).toBeTruthy()
    const headings = within(charlie).getAllByRole('heading').map((h) => h.textContent)
    expect(headings.indexOf('Now for Charlie')).toBeLessThan(headings.indexOf('Up next for Charlie (0)'))
    expect(within(charlie).getByRole('article', { name: 'Groom car GBX999' }).className).toContain('border-l-brand')
    expect(within(screen.getByRole('region', { name: 'Eyad' })).getByRole('img', { name: "Eyad's day: 1 waiting" })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Needs a look' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Flagged' })).toBeNull()
    expect(screen.getByRole('img', { name: '0 of 2 jobs done today' })).toBeTruthy()
  })
})

describe('Office hand over and paused jobs (Phase 38)', () => {
  it('a manager hands over a job in progress and a paused one, and a paused job has Edit with who and day fixed', async () => {
    const board: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
    const handOverTask = vi.fn(async () => board)
    const t = [
      job({ id: 'go', rego: 'GBX999', status: 'in_progress', startedAt: new Date().toISOString(), assignedTo: 'charlie' }),
      job({ id: 'held', rego: 'GBA202', status: 'queued', startedAt: new Date().toISOString(), pausedAt: new Date().toISOString(), assignedTo: 'eyad' }),
    ]
    tasks.splice(0, tasks.length, ...t)
    open({ handOverTask })
    expect((await screen.findAllByText('Paused')).length).toBeGreaterThan(0)
    await userEvent.click(await screen.findByRole('button', { name: 'Hand over Groom car GBA202' }))
    const dialog = screen.getByRole('dialog', { name: 'Hand over: Groom car GBA202' })
    await userEvent.click(within(dialog).getByRole('radio', { name: /Charlie/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hand over' }))
    expect(handOverTask).toHaveBeenCalledWith('rj', 'held', 'charlie', null)

    await userEvent.click(screen.getByRole('button', { name: 'Groom car GBA202, show details' }))
    const popup = screen.getAllByRole('dialog').find((d) => d.getAttribute('aria-labelledby') === 'job-popup-title')!
    expect(within(popup).queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(popup.textContent).toContain('This job is paused')
  })
})
