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
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('eyad'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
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

describe('the yard list', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('gb-yard-view', 'list')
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

  it.each([
    ['with a smooth scroll', false, 'smooth'],
    ['without gliding', true, 'auto'],
  ] as const)('scrolls to the car from a link %s when reduced motion is %s', async (_name, still, behavior) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? still : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const scrolls: ScrollIntoViewOptions[] = []
    window.HTMLElement.prototype.scrollIntoView = (o?: boolean | ScrollIntoViewOptions) => void scrolls.push(o as ScrollIntoViewOptions)
    open('/yards?car=GBA303')
    await screen.findByRole('button', { name: /GBA303/ })
    await waitFor(() => expect(scrolls.length).toBeGreaterThan(0))
    expect(scrolls.every((o) => o.behavior === behavior)).toBe(true)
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

describe('the yard map opens as the map on every screen', () => {
  beforeEach(() => {
    localStorage.clear()
    window.HTMLElement.prototype.scrollIntoView = () => {}
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(['phone', 'wide'] as const)('draws the map first on a %s, with the list one tap away and no swipe hint', async (width) => {
    screenIs(width)
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard map' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('group', { name: 'Moorhouse yard bays' })).toBeNull()
    expect(screen.queryByText(/Swipe it sideways/)).toBeNull()
    for (const name of ['Zoom in', 'Zoom out', 'Fit the whole yard']) expect(screen.getByRole('button', { name })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('group', { name: 'Moorhouse yard bays' })).toBeTruthy()
  })

  it('keeps a remembered List choice', async () => {
    localStorage.setItem('gb-yard-view', 'list')
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard bays' })).toBeTruthy()
  })

  it('opens the car over the map; Escape closes it and puts focus back on the bay', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    await userEvent.click(bay)
    const sheet = await screen.findByRole('region', { name: 'Car details' })
    expect(within(sheet).getByRole('heading', { name: 'Edit or move GBA202' })).toBeTruthy()
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Car details' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^GBA202, / }))
  })

  it('goes back to Fit when another yard is picked', async () => {
    open('/yards?yard=moorhouse')
    await userEvent.click(await screen.findByRole('button', { name: 'Zoom in' }))
    expect((screen.getByRole('button', { name: 'Fit the whole yard' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'St David St' }))
    expect((screen.getByRole('button', { name: 'Fit the whole yard' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('Escape in the car form does not close the sheet or lose what was typed', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    const note = await screen.findByPlaceholderText('Came back from the panel shop')
    await userEvent.type(note, 'half typed{Escape}')
    expect(screen.getByRole('region', { name: 'Car details' })).toBeTruthy()
    expect((note as HTMLInputElement).value).toBe('half typed')
  })

  it('the Close button closes the sheet too', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    await userEvent.click(await screen.findByRole('button', { name: 'Close details' }))
    expect(screen.queryByRole('region', { name: 'Car details' })).toBeNull()
  })

  it('a tap on a bay still opens it by keyboard (Enter) as well', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    bay.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('region', { name: 'Car details' })).toBeTruthy()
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
