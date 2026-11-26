// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import YardMap from './YardMap.tsx'

afterEach(cleanup)

function open(entry: string) {
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [] }
  let changed: () => void = () => {}
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('eyad'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, signOut: async () => {} }
  const store = { load: async () => state, subscribe: (cb: () => void) => ((changed = cb), () => {}) } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[entry]}>
        <YardMap />
      </MemoryRouter>
    </AppProvider>,
  )
  return {
    someoneElseSets: (rego: string, change: Partial<AppState['cars'][number]>) => {
      state = { ...state, cars: state.cars.map((c) => (c.rego === rego ? { ...c, ...change } : c)) }
      changed()
    },
  }
}

/** Pretends the screen is a phone (narrower than the sm breakpoint) or a wide one. */
function screenIs(width: 'phone' | 'wide') {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') ? width === 'wide' : false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

describe('the yard list on a phone', () => {
  beforeEach(() => {
    localStorage.clear()
    window.HTMLElement.prototype.scrollIntoView = () => {}
    screenIs('phone')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('groups bays under section names and shows each car and Empty bays', async () => {
    open('/yards?yard=moorhouse')
    const list = await screen.findByRole('group', { name: 'Moorhouse yard bays' })
    expect(within(list).getByRole('heading', { name: 'Left fence' })).toBeTruthy()
    expect(within(list).getByRole('heading', { name: 'Middle rows' })).toBeTruthy()
    const row = within(list).getByRole('button', { name: /GBA202/ })
    expect(row.textContent).toContain('middle row 1, bay 2')
    expect(row.textContent).toContain('Red Toyota Corolla')
    expect(row.textContent).toContain('Needs groom')
    expect(within(list).getAllByText('Empty').length).toBeGreaterThan(0)
    expect(screen.queryByRole('group', { name: 'Moorhouse yard map' })).toBeNull()
  })

  it('selects a row and opens the same panel as the drawn map', async () => {
    open('/yards?yard=moorhouse')
    const row = await screen.findByRole('button', { name: /GBA202/ })
    expect(row.getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(row)
    expect(await screen.findByRole('heading', { name: 'Edit or move GBA202' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /GBA202/ }).getAttribute('aria-pressed')).toBe('true')
    // An empty bay opens the add form.
    await userEvent.click(screen.getAllByText('Empty')[0].closest('button')!)
    expect(await screen.findByRole('heading', { name: /^Add a car/ })).toBeTruthy()
  })

  it('opens on the car from a link and marks its row', async () => {
    open('/yards?car=GBA303')
    expect((await screen.findByRole('button', { name: /GBA303/ })).getAttribute('aria-pressed')).toBe('true')
  })

  it('switches between List and Map, and remembers the choice', async () => {
    open('/yards?yard=moorhouse')
    await screen.findByRole('group', { name: 'Moorhouse yard bays' })
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: 'Map' }))
    expect(screen.getByRole('group', { name: 'Moorhouse yard map' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Moorhouse yard bays' })).toBeNull()
    expect(localStorage.getItem('gb-yard-view')).toBe('map')
    cleanup()
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard map' })).toBeTruthy()
  })
})

describe('the yard map on a wide screen', () => {
  it('has no List / Map toggle and draws the map', async () => {
    screenIs('wide')
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard map' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Show the yard as' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Moorhouse yard bays' })).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('the car panel on the yard map', () => {
  it('takes focus after a bay is picked', async () => {
    open('/yards?yard=moorhouse')
    await userEvent.click(await screen.findByRole('button', { name: /^GBA202, / }))
    const heading = await screen.findByRole('heading', { name: 'Edit or move GBA202' })
    await waitFor(() => expect(heading.closest('div[tabindex="-1"]')).toBe(document.activeElement))
  })

  it('resets its form when someone else changes the car', async () => {
    const other = open('/yards?yard=moorhouse&car=GBA202')
    const colour = (await screen.findByLabelText('Colour')) as HTMLSelectElement
    expect(colour.value).toBe('Red')
    act(() => other.someoneElseSets('GBA202', { colour: 'Blue' }))
    await waitFor(() => expect((screen.getByLabelText('Colour') as HTMLSelectElement).value).toBe('Blue'))
  })
})
