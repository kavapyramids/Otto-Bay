// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import { bayCountLine } from '../domain/cars.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Yards from './Yards.tsx'

afterEach(cleanup)
beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

function show() {
  const cars = [...CARS, { rego: 'GBZ900', make: 'Mazda 3', colour: 'Blue', yardId: null, slot: null, status: 'ready' as const }]
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars, tasks: [], log: [], photos: [], goneCars: [], colours: [] }
  let changed = () => {}
  const auth = { kind: 'pin', watch: (cb: (id: string) => void) => (cb('eyad'), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: (cb: () => void) => ((changed = cb), () => {}) } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={['/yards']}>
        <Yards />
      </MemoryRouter>
    </AppProvider>,
  )
  // The yard loses every car: the next load has none.
  return () => {
    state = { ...state, cars: [] }
    changed()
  }
}

describe('the Map page car list (Phase 31)', () => {
  beforeEach(() => localStorage.clear())
  // The plate is the row's first part.
  const plate = (row: HTMLElement) => row.querySelector('span')?.textContent
  const regos = (name: RegExp) => within(screen.getByRole('region', { name })).getAllByRole('link').map(plate)
  const all = () => screen.getAllByRole('region', { name: /, \d+ cars?$/ }).flatMap((r) => within(r).queryAllByRole('link')).map(plate)

  it('opens By status: Ready first, then every other status, every car once, ordinary parked cars included', async () => {
    show()
    await screen.findByRole('region', { name: /^Ready, / })
    expect(screen.getByRole('button', { name: 'By status' }).getAttribute('aria-pressed')).toBe('true')
    const titles = screen.getAllByRole('heading', { level: 2, name: /, \d+ cars?$/ }).map((h) => h.textContent?.replace(/, \d+ cars?$/, ''))
    expect(titles[0]).toBe('Ready')
    expect(titles).toContain('Needs groom')
    expect(regos(/^Ready, /)).toContain('GBZ900')
    expect(regos(/^Ready, /)).toContain('GBA101')
    // Every car once, across all the sections.
    expect(all().sort()).toEqual([...CARS.map((c) => c.rego), 'GBZ900'].sort())
  })

  it('By location: one section per yard, then Not in a yard, each row showing its status; the choice is remembered', async () => {
    show()
    await screen.findByRole('region', { name: /^Ready, / })
    await userEvent.click(screen.getByRole('button', { name: 'By location' }))
    const away = await screen.findByRole('region', { name: /^Not in a yard, / })
    expect(screen.getByRole('region', { name: /^Moorhouse, / })).toBeTruthy()
    expect(within(away).getByRole('link', { name: /GBZ900/ }).textContent).toContain('Ready')
    expect(within(within(away).getByRole('link', { name: /GBZ900/ })).getByText('Ready').querySelector('svg')).toBeTruthy()
    expect(all().sort()).toEqual([...CARS.map((c) => c.rego), 'GBZ900'].sort())
    expect(screen.queryByRole('region', { name: /^Ready, / })).toBeNull()

    cleanup()
    show()
    expect((await screen.findByRole('button', { name: 'By location' })).getAttribute('aria-pressed')).toBe('true')
    expect(await screen.findByRole('region', { name: /^Not in a yard, / })).toBeTruthy()
  })
})

describe('Yard at a glance (Phase 32)', () => {
  beforeEach(() => localStorage.clear())

  it('sits above the sort switch and writes out each yard\'s bays, every status count and the cars not in a yard, matching the lists', async () => {
    show()
    const card = await screen.findByRole('region', { name: 'Yard at a glance' })
    // Above the sort switch, in the panel's order.
    expect(card.compareDocumentPosition(screen.getByRole('group', { name: 'Sort the cars' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Each yard: the same numbers as the line above the map.
    for (const y of YARDS) {
      const bays = SLOTS.filter((s) => s.yardId === y.id)
      const [, used] = bayCountLine(bays, CARS.filter((c) => c.yardId === y.id)).match(/, (\d+) cars?,/)!
      expect(within(card).getByText(`${used} of ${bays.length} bays used, ${bays.length - Number(used)} free`)).toBeTruthy()
    }
    const all = CARS.length + 1
    expect(within(card).getByRole('heading', { name: `${all} cars by status` })).toBeTruthy()
    // The legend: each status's count is the size of its list below (By status).
    const legend = within(card).getByRole('list', { name: 'Cars by status' })
    for (const item of within(legend).getAllByRole('listitem')) {
      const [, word, count] = item.textContent!.match(/^(.*?)(\d+)$/)!
      expect(screen.getByRole('region', { name: `${word}, ${count} ${count === '1' ? 'car' : 'cars'}` })).toBeTruthy()
    }
    expect(within(card).getByText(`${CARS.filter((c) => !c.yardId).length + 1} not in a yard`)).toBeTruthy() // the sample's away cars, and GBZ900
  })

  it('a status in the legend opens a pop-up of exactly its cars from the list By status (a car not in a yard says so); closing it puts focus back', async () => {
    const user = userEvent.setup()
    show()
    const card = await screen.findByRole('region', { name: 'Yard at a glance' })
    const legend = within(card).getByRole('list', { name: 'Cars by status' })
    // The legend runs in the list By status's order, Ready first.
    const sections = screen.getAllByRole('heading', { level: 2, name: /, \d+ cars?$/ }).map((h) => h.textContent?.replace(/, \d+ cars?$/, ''))
    expect(within(legend).getAllByRole('button').map((b) => b.getAttribute('aria-label')?.replace(/, \d+ cars?, show list$/, ''))).toEqual(sections)
    const plates = (el: HTMLElement) => within(el).getAllByRole('link').map((row) => row.querySelector('span')?.textContent)
    for (const word of sections) {
      const listed = plates(screen.getByRole('region', { name: new RegExp(`^${word}, `) }))
      const entry = within(legend).getByRole('button', { name: `${word}, ${listed.length} ${listed.length === 1 ? 'car' : 'cars'}, show list` })
      await user.click(entry)
      const popup = screen.getByRole('dialog', { name: `${word}, ${listed.length} ${listed.length === 1 ? 'car' : 'cars'}` })
      expect(plates(popup)).toEqual(listed)
      if (word === 'Ready') expect(within(popup).getByRole('link', { name: /GBZ900/ }).textContent).toContain('Not in a yard')
      await user.click(within(popup).getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(entry)
    }
  })

  it('closes the status pop-up when its cars all disappear, instead of showing an empty list', async () => {
    const user = userEvent.setup()
    const dropCars = show()
    const card = await screen.findByRole('region', { name: 'Yard at a glance' })
    await user.click(within(card).getByRole('button', { name: /^Ready, \d+ cars?, show list$/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => dropCars())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})
