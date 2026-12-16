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

/** Phase 34: the Staff page grouped by team, the Manage sheet's team picker, and a team manager's smaller view. */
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
const staff = [...STAFF, MIA, ANA, PAT]

function backend(who: string, extra: Partial<DataStore> = {}): Backend {
  const state: AppState = { staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], goneCars: [], colours: [] }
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

describe('the manager view, grouped by team', () => {
  it('shows the headings in order, with team managers named by team, and hides empty ones', async () => {
    show('tracy')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(headings()).toEqual(['Used cars', 'New cars', 'Service team', 'Groomers', 'No team yet', 'Managers'])
    const used = screen.getByRole('heading', { name: 'Used cars' }).closest('section')!
    expect(within(used).getByText('Used-car manager')).toBeTruthy()
    expect(within(screen.getByRole('heading', { name: 'New cars' }).closest('section')!).getByText('New-car manager')).toBeTruthy()
    expect(within(screen.getByRole('heading', { name: 'Service team' }).closest('section')!).getByText('Service')).toBeTruthy()
  })

  it('only groomers get a status word, and there is no Pick a team button', async () => {
    show('tracy')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(screen.getAllByText(/^(Free|Busy|On a break|Off shift)$/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /Pick a team/ })).toBeNull()
  })

  it('Change details has the team choice for someone with no team, and saves it through the store', async () => {
    const setStaffTeam = vi.fn(async () => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], goneCars: [], colours: [] }) as AppState)
    show('tracy', { setStaffTeam })
    await instant().click(await screen.findByRole('button', { name: 'Manage Pat' }))
    await instant().click(screen.getByRole('button', { name: 'Change Pat' }))
    const sheet = screen.getByRole('dialog', { name: 'Pat' })
    await instant().selectOptions(within(sheet).getByLabelText('Team'), 'new_cars')
    await instant().click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(setStaffTeam).toHaveBeenCalledWith('tracy', 'pat', 'new_cars')
  })
})

describe('the Manage sheet', () => {
  it('has a Team picker for sales people, and offers Team manager only to someone in new or used cars', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Rosie' }))
    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    const roles = [...screen.getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)
    expect(roles).toEqual(['Groomer', 'Sales', 'Team manager'])
    expect([...screen.getByLabelText('Team').querySelectorAll('option')].map((o) => o.textContent)).toEqual(['No team yet', 'New cars', 'Used cars', 'Service team'])
  })

  it('says why Team manager is missing for someone with no team or the service team', async () => {
    show('tracy')
    await instant().click(await screen.findByRole('button', { name: 'Manage Kiz' }))
    await instant().click(screen.getByRole('button', { name: 'Change Kiz' }))
    expect([...screen.getByLabelText('Role').querySelectorAll('option')].map((o) => o.textContent)).not.toContain('Team manager')
    expect(screen.getByText(/Pick New cars or Used cars first/)).toBeTruthy()
  })

  it('saves a new team manager with the team first, then the role', async () => {
    const calls: string[] = []
    const ok = async () => ({ staff, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], goneCars: [], colours: [] }) as AppState
    show('tracy', {
      setStaffTeam: vi.fn(async () => (calls.push('team'), ok())),
      updateStaff: vi.fn(async () => (calls.push('role'), ok())),
    })
    await instant().click(await screen.findByRole('button', { name: 'Manage Martin' }))
    await instant().click(screen.getByRole('button', { name: 'Change Martin' }))
    await instant().selectOptions(screen.getByLabelText('Role'), 'team_manager')
    await instant().selectOptions(screen.getByLabelText('Team'), 'used_cars')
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
    await instant().selectOptions(screen.getByLabelText('Team'), 'service')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0)
  })
})

describe('the team manager view', () => {
  it('names the team, lists only that team and themselves, and has no Add', async () => {
    show('mia')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(headings()).toEqual(['Your team: Used cars'])
    expect(screen.getByText('Jean')).toBeTruthy()
    for (const gone of ['Martin', 'Kiz', 'Eyad', 'Tracy', 'RJ', 'Ana', 'Pat']) expect(screen.queryByText(gone)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add a person' })).toBeNull()
  })

  it('has no Manage on their own row', async () => {
    show('mia')
    await screen.findByRole('button', { name: 'Manage Rosie' })
    expect(screen.queryByRole('button', { name: 'Manage Mia' })).toBeNull()
    expect(screen.getByText('Used-car manager')).toBeTruthy()
  })

  it('offers name, work email, Reset PIN, Reset password and Unlock, and no role, team or Turn off', async () => {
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
    expect(headings()).toEqual(['Your team: New cars'])
  })
})
