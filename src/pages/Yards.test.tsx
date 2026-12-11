// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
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

describe('the Map page car lists', () => {
  it('shows each car in exactly one list: Ready in a yard, or Not in a yard', async () => {
    show()
    const ready = await screen.findByRole('region', { name: /^Ready, / })
    const away = screen.getByRole('region', { name: /^Not in a yard, / })
    expect(within(away).getByRole('link', { name: /GBZ900/ })).toBeTruthy()
    expect(within(ready).queryByRole('link', { name: /GBZ900/ })).toBeNull()
    expect(within(ready).getByRole('link', { name: /GBA101/ })).toBeTruthy()
    // One Ready heading and one Not in a yard heading on the whole page, and no plate listed twice.
    expect(screen.getAllByRole('heading', { name: /^Ready, / })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { name: /^Not in a yard, / })).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: /GBZ900/ })).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: /GBA101/ })).toHaveLength(1)
  })

  it('shows each Not in a yard car\'s status, word and icon', async () => {
    show()
    const away = await screen.findByRole('region', { name: /^Not in a yard, / })
    expect(within(away).getByRole('link', { name: /GBZ900/ }).textContent).toContain('Ready')
    expect(within(within(away).getByRole('link', { name: /GBZ900/ })).getByText('Ready').querySelector('svg')).toBeTruthy()
  })
})
