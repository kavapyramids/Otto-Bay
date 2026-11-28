// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Header from './Header.tsx'

afterEach(cleanup)

async function tabsFor(who: string): Promise<string[]> {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    </AppProvider>,
  )
  const nav = await screen.findByRole('navigation', { name: 'Dashboards' })
  return [...nav.querySelectorAll('a')].map((a) => a.textContent ?? '')
}

describe('the Calendar tab', () => {
  it('is there for a groomer, after Map', async () => {
    expect(await tabsFor('eyad')).toEqual(['My jobs', 'Map', 'Calendar', 'Office'])
  })

  it('is there for office staff and sales', async () => {
    expect(await tabsFor('tracy')).toContain('Calendar')
    cleanup()
    expect(await tabsFor('rosie')).toEqual(['Office', 'Map', 'Calendar'])
  })
})
