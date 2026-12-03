// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { moveSection } from '../domain/yardEdit.ts'
import { layoutOf } from '../domain/yards.ts'
import { AppProvider } from '../state.tsx'
import YardEditor from './YardEditor.tsx'

afterEach(cleanup)
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

const save = vi.fn()

async function setup(who: string, at = '/yards/edit?yard=moorhouse') {
  save.mockReset()
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [] }
  const store = { load: async () => state, subscribe: () => () => {}, saveYardLayout: async (...a: unknown[]) => (save(...a), state) } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  const router = createMemoryRouter(
    [
      { path: '/yards/edit', element: <YardEditor /> },
      { path: '/yards', element: <p>The map tab</p> },
      { path: '/office', element: <p>Office</p> },
    ],
    { initialEntries: [at] },
  )
  render(
    <AppProvider backend={backend}>
      <RouterProvider router={router} />
    </AppProvider>,
  )
  await screen.findByRole('heading', { name: 'Edit layout' })
  return router
}

const middle = () => screen.getByRole('button', { name: /^Middle rows section/ })
const rowsOutput = () => screen.getByRole('group', { name: 'Rows' }).querySelector('output')!.textContent

describe('YardEditor (Phase 25)', () => {
  it('sends sales away', async () => {
    const router = await setup('rosie').catch(() => null)
    expect(router).toBeNull()
    expect(await screen.findByText('Office')).toBeTruthy()
  })

  it('idle: a hint and Add section, no section controls', async () => {
    await setup('tracy')
    expect(screen.getByText('Tap a section on the map to edit it.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add section' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Rows' })).toBeNull()
  })

  it('selecting a section shows a collapsed summary; the toggle opens the controls', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    expect(middle().getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Middle rows' })).toBeTruthy()
    expect(screen.getByText('2 rows, 4 bays each. Nose in.')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: 'Show section controls' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide section controls' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('steppers change the draft, say the new value, and Undo steps back', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    expect(rowsOutput()).toBe('2')
    await user.click(screen.getByRole('button', { name: 'More rows' }))
    expect(rowsOutput()).toBe('3')
    expect(screen.getByRole('group', { name: 'Rows' }).querySelector('output')!.getAttribute('aria-live')).toBe('polite')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(rowsOutput()).toBe('2')
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a move that would change nothing is disabled', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Left fence section/ }))
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    const layout = layoutOf({ yards: YARDS, sections: SECTIONS, slots: SLOTS }, 'moorhouse')
    const fence = SECTIONS.find((x) => x.id === 'moorhouse-L')!
    const names = { left: 'Move left one bay', up: 'Move up one bay', down: 'Move down one bay', right: 'Move right one bay' } as const
    for (const dir of ['left', 'up', 'down', 'right'] as const) {
      const button = screen.getByRole('button', { name: names[dir] }) as HTMLButtonElement
      expect(button.disabled, dir).toBe(moveSection(layout, fence.id, dir) === null)
    }
  })

  it('Escape collapses the open sheet', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Show section controls' })).toBeTruthy()
  })

  it('a change that would strand a car is refused, with a link to the car', async () => {
    const user = userEvent.setup()
    await setup('tracy', '/yards/edit?yard=st-david')
    await user.click(screen.getByRole('button', { name: /^Middle rows section/ }))
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    await user.click(screen.getByRole('button', { name: 'Fewer rows' }))
    expect(rowsOutput()).toBe('2')
    const link = await screen.findByRole('link', { name: 'Open GBA525' })
    expect(link.getAttribute('href')).toContain('car=GBA525')
  })

  it('Close asks first when there are unsaved changes, and Keep editing stays', async () => {
    const user = userEvent.setup()
    const router = await setup('tracy')
    await user.click(middle())
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    await user.click(screen.getByRole('button', { name: 'More rows' }))
    await user.click(screen.getByRole('link', { name: 'Close' }))
    expect(await screen.findByText('Leave without saving?')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByText('Leave without saving?')).toBeNull())
    expect(router.state.location.pathname).toBe('/yards/edit')
    await user.click(screen.getByRole('link', { name: 'Close' }))
    await user.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(await screen.findByText('The map tab')).toBeTruthy()
  })

  it('Close with nothing changed leaves straight away', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('link', { name: 'Close' }))
    expect(await screen.findByText('The map tab')).toBeTruthy()
  })

  it('switching yard with unsaved changes asks first', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    await user.click(screen.getByRole('button', { name: 'More rows' }))
    await user.click(screen.getByRole('button', { name: /change yard/ }))
    await user.click(screen.getByRole('button', { name: 'St David St' }))
    expect(await screen.findByText('Leave without saving?')).toBeTruthy()
  })

  it('Save sends the draft and says it is saved', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(middle())
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    await user.click(screen.getByRole('button', { name: 'More rows' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
  })

  it('Add section selects the new section with its sheet open', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    expect(await screen.findByRole('heading', { name: 'New section' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hide section controls' })).toBeTruthy()
  })
})
