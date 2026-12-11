// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Yards from './Yards.tsx'

afterEach(cleanup)
beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

function show() {
  const cars = [...CARS, { rego: 'GBZ900', make: 'Mazda 3', colour: 'Blue', yardId: null, slot: null, status: 'ready' as const }]
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars, tasks: [], log: [], photos: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string) => void) => (cb('eyad'), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={['/yards']}>
        <Yards />
      </MemoryRouter>
    </AppProvider>,
  )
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
