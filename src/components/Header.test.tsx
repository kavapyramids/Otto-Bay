// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Header from './Header.tsx'

afterEach(cleanup)

function renderHeader(who: string, tasks: AppState['tasks'] = []) {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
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
}

async function tabsFor(who: string): Promise<string[]> {
  renderHeader(who)
  const nav = await screen.findByRole('navigation', { name: 'Dashboards' })
  return [...nav.querySelectorAll('a')].map((a) => a.textContent ?? '')
}

describe('the Calendar tab', () => {
  it('is there for a groomer, after Cars', async () => {
    expect(await tabsFor('eyad')).toEqual(['My jobs', 'Map', 'Cars', 'Calendar'])
  })

  it('is there for office staff and sales', async () => {
    expect(await tabsFor('tracy')).toContain('Calendar')
    cleanup()
    expect(await tabsFor('rosie')).toEqual(['Office', 'Map', 'Cars', 'Calendar'])
  })
})

describe('the tab order', () => {
  it('is Office, Map, Cars, Calendar, Reports, Staff for a general manager', async () => {
    expect(await tabsFor('rj')).toEqual(['Office', 'Map', 'Cars', 'Calendar', 'Reports', 'Staff'])
  })

  it('has Cars for everyone and no Office tab for a groomer', async () => {
    for (const who of ['eyad', 'tracy', 'rosie', 'rj']) {
      expect(await tabsFor(who)).toContain('Cars')
      cleanup()
    }
    expect(await tabsFor('eyad')).not.toContain('Office')
  })
})

describe('the logo', () => {
  it('has no site name beside it', async () => {
    renderHeader('rj')
    await screen.findByRole('navigation', { name: 'Dashboards' })
    const logo = document.querySelector('header a[href="/"]')
    expect(logo?.textContent).toBe('')
    // One inline drawing named Ottobay, no image files (so only one logo is ever fetched).
    expect([...(logo?.children ?? [])].map((c) => c.tagName)).toEqual(['svg'])
    expect(logo?.querySelector('svg')?.getAttribute('aria-label')).toBe('Ottobay')
  })
})

describe('the status beside a groomer\'s name (Phase 33)', () => {
  it('shows the word, Free with nothing started and Busy with a job on the go; office staff show none', async () => {
    renderHeader('eyad')
    expect(await screen.findByText('Free')).toBeTruthy()
    cleanup()
    renderHeader('eyad', [makeTask({ id: 'j1', status: 'in_progress', assignedTo: 'eyad' })])
    expect(await screen.findByText('Busy')).toBeTruthy()
    cleanup()
    renderHeader('tracy')
    await screen.findByRole('navigation', { name: 'Dashboards' })
    expect(screen.queryByText('Free')).toBeNull()
  })
})
