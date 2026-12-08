// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { moveSection } from '../domain/yardEdit.ts'
import { layoutOf, type YardLayout } from '../domain/yards.ts'
import { AppProvider } from '../state.tsx'
import YardEditor from './YardEditor.tsx'

afterEach(cleanup)
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

const save = vi.fn()

async function setup(who: string, at = '/yards/edit?yard=moorhouse', reload?: (saved: YardLayout, state: AppState) => AppState) {
  save.mockReset()
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [] }
  const store = { load: async () => state, subscribe: () => () => {}, saveYardLayout: async (id: string, layout: YardLayout) => (save(id, layout), reload ? reload(layout, state) : state) } as unknown as DataStore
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
  it('sales may edit the layout too (Phase 28)', async () => {
    await setup('rosie')
    expect(screen.getByText('Tap a section on the map to edit it.')).toBeTruthy()
  })

  it('idle: a hint and Add section, no section controls', async () => {
    await setup('tracy')
    expect(screen.getByText('Tap a section on the map to edit it.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add section' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Rows' })).toBeNull()
  })

  it('selecting a section opens its controls by themselves; the toggle folds them away and back', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    expect(middle().getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Middle rows' })).toBeTruthy()
    expect(screen.getByText('2 rows, 4 bays each. Nose in.')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: 'Hide section controls' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Show section controls' }).getAttribute('aria-expanded')).toBe('false')
    await user.click(screen.getByRole('button', { name: 'Show section controls' }))
    expect(screen.getByRole('button', { name: 'Hide section controls' })).toBeTruthy()
  })

  it('steppers change the draft, say the new value, and Undo steps back', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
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
    screen.getByLabelText('Name').focus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Show section controls' })).toBeTruthy()
  })

  it('a change that would strand a car is refused, with a link to the car', async () => {
    const user = userEvent.setup()
    await setup('tracy', '/yards/edit?yard=st-david')
    await user.click(screen.getByRole('button', { name: /^Middle rows section/ }))
    await user.click(screen.getByRole('button', { name: 'Fewer rows' }))
    expect(rowsOutput()).toBe('2')
    const link = await screen.findByRole('link', { name: 'Open GBA525' })
    expect(link.getAttribute('href')).toContain('car=GBA525')
  })

  it('Close asks first when there are unsaved changes, and Keep editing stays', async () => {
    const user = userEvent.setup()
    const router = await setup('tracy')
    await user.click(middle())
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
    await user.click(screen.getByRole('button', { name: 'More rows' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
  })

  it('after Save the reloaded layout, in the order the live loader returns, is not a change (Save is off again, leaving is not asked)', async () => {
    const user = userEvent.setup()
    // What the live loader returns: sections by letter, bays in no fixed order, the name as saved (trimmed).
    const reload = (saved: YardLayout, before: AppState): AppState => ({
      ...before,
      yards: before.yards.map((y) => (y.id === saved.yardId ? { ...y, name: saved.name.trim() } : y)),
      sections: [...before.sections.filter((x) => x.yardId !== saved.yardId), ...[...saved.sections].sort((a, b) => a.prefix.localeCompare(b.prefix))],
      slots: [...before.slots.filter((x) => x.yardId !== saved.yardId), ...[...saved.slots].reverse()],
    })
    const router = await setup('tracy', '/yards/edit?yard=moorhouse', reload)
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    await user.click(screen.getByRole('button', { name: /change yard/ }))
    await user.type(screen.getByLabelText('Yard name'), ' ')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('link', { name: 'Close' }))
    expect(await screen.findByText('The map tab')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/yards')
  })

  it('the yard chip name holds its visible words', async () => {
    await setup('tracy')
    expect(screen.getByRole('button', { name: 'Edit layout Moorhouse, change yard' })).toBeTruthy()
  })

  it('Escape closes the yard menu and puts focus back on the chip', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    const chip = screen.getByRole('button', { name: /change yard/ })
    await user.click(chip)
    await user.click(screen.getByLabelText('Yard name'))
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Yard name')).toBeNull()
    expect(document.activeElement).toBe(chip)
  })

  it('a press outside closes the yard menu, a press inside does not', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /change yard/ }))
    await user.click(screen.getByLabelText('Yard name'))
    expect(screen.queryByLabelText('Yard name')).toBeTruthy()
    await user.click(screen.getByRole('heading', { name: 'Edit layout', hidden: true }))
    expect(screen.queryByLabelText('Yard name')).toBeNull()
  })

  it('Add section selects the new section with its sheet open', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    expect(await screen.findByRole('heading', { name: 'New section' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hide section controls' })).toBeTruthy()
  })

  it('there is no More fold: the Section letter sits beside the Name', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    expect(screen.queryByText('More', { exact: true })).toBeNull()
    expect((screen.getByLabelText('Section letter') as HTMLInputElement).value).toBe('M')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Middle rows')
  })

  it('a new letter that would strand a car is refused at once, with a link to the car', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    const letter = screen.getByLabelText('Section letter') as HTMLInputElement
    await user.clear(letter)
    await user.type(letter, 'N')
    expect(letter.value).toBe('M')
    expect(await screen.findByRole('link', { name: 'Open GBA202' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a new letter on a section with no cars renames its bays, and a clash with another section blocks Save', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    const letter = screen.getByLabelText('Section letter') as HTMLInputElement
    await user.clear(letter)
    await user.type(letter, 'l')
    expect(letter.value).toBe('L')
    expect((await screen.findByRole('alert')).textContent).toBe('Two sections use the letter L. Give each section its own letter.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('the zoom buttons are in the editor', async () => {
    await setup('tracy')
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show the whole yard' })).toBeTruthy()
  })

  it('a picked bay has a Bay name box beside its code and Remove bay; typing names it, clearing takes the name off', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    const box = screen.getByLabelText('Bay name') as HTMLInputElement
    expect(box.maxLength).toBe(10)
    expect(screen.getByText('M2-1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove bay' })).toBeTruthy()
    await user.type(box, 'Wash')
    expect(box.value).toBe('Wash')
    // The map's bay is now named, with its code, and typing was one undo step.
    expect(screen.getByRole('button', { name: 'Empty, Wash (M2-1)' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect((screen.getByLabelText('Bay name') as HTMLInputElement).value).toBe('')
    await user.type(screen.getByLabelText('Bay name'), 'Wash')
    await user.clear(screen.getByLabelText('Bay name'))
    expect(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ })).toBeTruthy()
  })

  it('a bad or repeated bay name shows in the usual place and blocks Save', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    await user.type(screen.getByLabelText('Bay name'), 'Wash!')
    expect((await screen.findByRole('alert')).textContent).toBe('Bay names can only have letters, numbers, spaces and hyphens.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await user.clear(screen.getByLabelText('Bay name'))
    await user.type(screen.getByLabelText('Bay name'), 'Wash')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 2/ }))
    await user.type(screen.getByLabelText('Bay name'), 'wash')
    expect((await screen.findByRole('alert')).textContent).toBe('Another bay in this yard is already called Wash.')
  })

  it('Save sends the bay name', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    await user.type(screen.getByLabelText('Bay name'), 'Wash')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const layout = save.mock.calls[0][1] as YardLayout
    expect(layout.slots.find((b) => b.code === 'M2-1')?.name).toBe('Wash')
  })
})
