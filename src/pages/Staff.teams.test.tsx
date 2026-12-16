// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import type { Staff as Person } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
import Staff from './Staff.tsx'

/** Phase 34, then Phase 36 (departments): the Staff page grouped by department, the Manage sheet's department picker, and a department manager's smaller view. */
const instant = () => userEvent.setup({ delay: null })
afterEach(cleanup)
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

const MIA: Person = { id: 'mia', name: 'Mia', role: 'team_manager', rank: 1, shiftStatus: 'on_shift', active: true, team: 'used_cars' }
const ANA: Person = { id: 'ana', name: 'Ana', role: 'team_manager', rank: 1, shiftStatus: 'on_shift', active: true, team: 'new_cars' }
const PAT: Person = { id: 'pat', name: 'Pat', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true, team: null }
const TIA: Person = { id: 'tia', name: 'Tia', role: 'team_manager', rank: 1, shiftStatus: 'on_shift', active: true, team: 'service' }
const staff = [...STAFF, MIA, ANA, PAT, TIA]

function backend(who: string, extra: Partial<DataStore> = {}): Backend {
  const state: AppState = { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {}, workEmails: async () => ({}), notSetUp: async () => [], ...extra } as unknown as DataStore
  return { source: 'supabase', store, auth }
}
const show = (who: string, extra?: Partial<DataStore>) =>
  render(
    <AppProvider backend={backend(who, extra)}>
      <MemoryRouter>
        <Staff />
      </MemoryRouter>
    </AppProvider>,
  )
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

describe('the manager view, grouped by department', () => {
  it('shows the departments in order, with groomers and department managers under theirs, and says department, never team', async () => {
    show('tracy')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(headings()).toEqual(['Used cars', 'New cars', 'Service', 'No department yet', 'Managers'])
    const used = screen.getByRole('heading', { name: 'Used cars' }).closest('section')!
    expect(within(used).getByText('Department manager')).toBeTruthy()
    expect(within(screen.getByRole('heading', { name: 'New cars' }).closest('section')!).getByText('Department manager')).toBeTruthy()
    expect(within(screen.getByRole('heading', { name: 'Service' }).closest('section')!).getAllByText('Mechanic')).toHaveLength(3)
    const none = screen.getByRole('heading', { name: 'No department yet' }).closest('section')!
    expect(within(none).getByText('Eyad')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\bteam\b/i)
  })

  it('only groomers and mechanics get a status word, and there is no Pick a team button', async () => {
    show('tracy')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(screen.getAllByText(/^(Free|Busy|On a break|Off shift)$/)).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /Pick a team/ })).toBeNull()
  })

  it('Change details has the department choice for someone with none, and saves it through the store', async () => {
    const setStaffTeam = vi.fn(async () => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }) as AppState)
    show('tracy', { setStaffTeam })
    await instant().click(await screen.findByRole('button', { name: 'Manage Pat' }))
    await instant().click(screen.getByRole('button', { name: 'Change Pat' }))
    const sheet = screen.getByRole('dialog', { name: 'Pat' })
    await instant().selectOptions(within(sheet).getByLabelText('Department'), 'new_cars')
    await instant().click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(setStaffTeam).toHaveBeenCalledWith('tracy', 'pat', 'new_cars')
  })
})

describe('the Manage sheet', () => {
  it('has a Department picker, and offers Department manager only to someone who has a department', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Rosie' }))
    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    const roles = [...screen.getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)
    expect(roles).toEqual(['Groomer', 'Mechanic', 'Sales', 'Department manager'])
    expect([...screen.getByLabelText('Department').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['No department yet', 'New cars', 'Used cars'])
  })

  it('shows Service as fixed text, with no Department picker, when the role is Mechanic', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Rosie' }))
    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    await instant().selectOptions(screen.getByLabelText('Role'), 'mechanic')
    expect(screen.getByText('Department: Service')).toBeTruthy()
    expect(screen.queryByLabelText('Department')).toBeNull()
  })

  it('shows the department choice for a groomer too, and says why Department manager is missing for someone with no department', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Eyad' }))
    await instant().click(screen.getByRole('button', { name: 'Change Eyad' }))
    expect([...screen.getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)).not.toContain('Department manager')
    expect(screen.getByText(/Pick a department first/)).toBeTruthy()
    expect(screen.getByLabelText('Department')).toBeTruthy()
  })

  it('offers Department manager to someone in the Service department', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Kiz' }))
    await instant().click(screen.getByRole('button', { name: 'Change Kiz' }))
    expect([...screen.getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)).toContain('Department manager')
  })

  it('saves a new team manager with the team first, then the role', async () => {
    const calls: string[] = []
    const ok = async () => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }) as AppState
    show('tracy', {
      setStaffTeam: vi.fn(async () => (calls.push('team'), ok())),
      updateStaff: vi.fn(async () => (calls.push('role'), ok())),
    })
    await instant().click(await screen.findByRole('button', { name: 'Manage Martin' }))
    await instant().click(screen.getByRole('button', { name: 'Change Martin' }))
    await instant().selectOptions(screen.getByLabelText('Role'), 'team_manager')
    await instant().selectOptions(screen.getByLabelText('Department'), 'used_cars')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(calls).toEqual(['team', 'role'])
  })

  it('shows a database refusal in the usual words', async () => {
    const setStaffTeam = vi.fn(async () => {
      throw Object.assign(new Error('Only sales people and team managers have a team to choose.'), { code: 'P0001' })
    })
    show('tracy', { setStaffTeam })
    await instant().click(await screen.findByRole('button', { name: 'Manage Pat' }))
    await instant().click(screen.getByRole('button', { name: 'Change Pat' }))
    await instant().selectOptions(screen.getByLabelText('Department'), 'used_cars')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0)
  })
})

describe('the department manager view', () => {
  it('names the department, lists only that department and themselves, and has Add a person', async () => {
    show('mia')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(headings()).toEqual(['Your department: Used cars'])
    expect(screen.getByText('Jean')).toBeTruthy()
    for (const gone of ['Martin', 'Kiz', 'Eyad', 'Tracy', 'RJ', 'Ana', 'Pat']) expect(screen.queryByText(gone)).toBeNull()
    expect(screen.getByRole('button', { name: 'Add a person' })).toBeTruthy()
  })

  it('adds a groomer or a sales person into their own department, with no department or other role to pick', async () => {
    const addStaff = vi.fn(async () => ({ state: { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] } as AppState, notice: null }))
    show('mia', { addStaff })
    await instant().click(await screen.findByRole('button', { name: 'Add a person' }))
    const form = screen.getByRole('dialog', { name: 'Add a person' })
    expect([...within(form).getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Groomer', 'Sales'])
    expect(within(form).queryByLabelText('Department')).toBeNull()
    expect(within(form).getByText('They join your department: Used cars.')).toBeTruthy()
    await instant().type(within(form).getByLabelText('First name'), 'Zed')
    await instant().type(within(form).getByLabelText('Work email'), 'zed@example.com')
    await instant().click(within(form).getByRole('button', { name: 'Add' }))
    expect(addStaff).toHaveBeenCalledWith('mia', { name: 'Zed', role: 'groomer', email: 'zed@example.com', team: 'used_cars' })
  })

  it('a branch manager adding a mechanic sees Service as fixed text and sends it', async () => {
    const addStaff = vi.fn(async () => ({ state: { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] } as AppState, notice: null }))
    show('tracy', { addStaff })
    await instant().click(await screen.findByRole('button', { name: 'Add a person' }))
    const form = screen.getByRole('dialog', { name: 'Add a person' })
    await instant().selectOptions(within(form).getByLabelText('Role'), 'mechanic')
    expect(within(form).getByText('Department: Service')).toBeTruthy()
    expect(within(form).queryByLabelText('Department')).toBeNull()
    await instant().type(within(form).getByLabelText('First name'), 'Zed')
    await instant().type(within(form).getByLabelText('Work email'), 'zed@example.com')
    await instant().click(within(form).getByRole('button', { name: 'Add' }))
    expect(addStaff).toHaveBeenCalledWith('tracy', { name: 'Zed', role: 'mechanic', email: 'zed@example.com', team: 'service' })
  })

  it('the Service department manager adds only a mechanic, into Service (owner, 16 Dec 2026)', async () => {
    const addStaff = vi.fn(async () => ({ state: { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] } as AppState, notice: null }))
    show('tia', { addStaff })
    await instant().click(await screen.findByRole('button', { name: 'Add a person' }))
    const form = screen.getByRole('dialog', { name: 'Add a person' })
    expect([...within(form).getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Mechanic'])
    expect(within(form).getByText('They join your department: Service.')).toBeTruthy()
    await instant().type(within(form).getByLabelText('First name'), 'Zed')
    await instant().type(within(form).getByLabelText('Work email'), 'zed@example.com')
    await instant().click(within(form).getByRole('button', { name: 'Add' }))
    expect(addStaff).toHaveBeenCalledWith('tia', { name: 'Zed', role: 'mechanic', email: 'zed@example.com', team: 'service' })
  })

  it('has no Manage on their own row', async () => {
    show('mia')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(screen.queryByRole('button', { name: 'Manage Mia' })).toBeNull()
    expect(screen.getByText('Department manager')).toBeTruthy()
  })

  it('offers name, work email, Reset PIN, Reset password and Unlock, and no role, department or Turn off', async () => {
    show('mia')
    await instant().click(await screen.findByRole('button', { name: 'Manage Rosie' }))
    const sheet = screen.getByRole('dialog', { name: 'Rosie' })
    expect(within(sheet).getByRole('button', { name: "Reset Rosie's PIN" })).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: "Reset Rosie's password" })).toBeTruthy()
    expect(within(sheet).getByRole('button', { name: "Unlock Rosie's sign-in" })).toBeTruthy()
    expect(within(sheet).queryByRole('button', { name: 'Turn off Rosie' })).toBeNull()
    await instant().click(within(sheet).getByRole('button', { name: 'Change Rosie' }))
    expect(within(sheet).getByLabelText('First name')).toBeTruthy()
    expect(within(sheet).getByLabelText('Work email')).toBeTruthy()
    expect(within(sheet).queryByLabelText('Role')).toBeNull()
    expect(within(sheet).queryByLabelText('Team')).toBeNull()
  })

  it('a new-car manager sees New cars', async () => {
    show('ana')
    await screen.findByRole('button', { name: 'Manage Martin' })
    expect(headings()).toEqual(['Your department: New cars'])
  })
})
