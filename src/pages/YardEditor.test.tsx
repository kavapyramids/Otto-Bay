// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { type YardLayout } from '../domain/yards.ts'
import { AppProvider } from '../state.tsx'
import YardEditor from './YardEditor.tsx'

afterEach(cleanup)
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

const save = vi.fn()
/** Another device saves: the screen reloads with the state this returns. Set by setup. */
let elsewhere: (next: (s: AppState) => AppState) => void

async function setup(who: string, at = '/yards/edit?yard=moorhouse', reload?: (saved: YardLayout, state: AppState) => AppState) {
  save.mockReset()
  let changed = () => {}
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const store = { load: async () => state, subscribe: (cb: () => void) => ((changed = cb), () => {}), saveYardLayout: async (id: string, layout: YardLayout) => (save(id, layout), reload ? reload(layout, state) : state) } as unknown as DataStore
  elsewhere = (next) => ((state = next(state)), changed())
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
const said = () => document.querySelector('[aria-live="polite"].sr-only')!.textContent
/** The selected section's keys: an arrow moves it one bay, Shift and an arrow changes its size. */
async function press(user: ReturnType<typeof userEvent.setup>, section: HTMLElement, keys: string) {
  section.focus()
  await user.keyboard(keys)
}
const moreRows = (user: ReturnType<typeof userEvent.setup>) => press(user, middle(), '{Shift>}{ArrowDown}{/Shift}')

describe('YardEditor (Phase 25)', () => {
  it('sales may edit the layout too (Phase 28)', async () => {
    await setup('rosie')
    expect(screen.getByText(/a block or a section to edit it/)).toBeTruthy()
  })

  it('idle: a hint and Add section, no section controls', async () => {
    await setup('tracy')
    expect(screen.getByText(/a block or a section to edit it/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add section' })).toBeTruthy()
    expect(screen.queryByText('Size')).toBeNull()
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

  it('the steppers and move arrows are gone: the size is plain words, with how to drag and the keys', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    for (const name of ['More rows', 'Fewer rows', 'More bays in each row', 'Move left one bay', 'Move up one bay']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByText('2 rows of 4 bays')).toBeTruthy()
    // Phase 30: the spec's shorter help.
    expect(screen.getByText(/Drag the handles on the map to change it\./)).toBeTruthy()
    expect(screen.getByText(/the arrow keys move it and Shift with an arrow changes its size/)).toBeTruthy()
    expect(middle().getAttribute('aria-describedby')).toBeTruthy()
  })

  it('idle: just the one-line hint (Phase 30)', async () => {
    await setup('tracy')
    expect(screen.getByText(/a block or a section to edit it/)).toBeTruthy()
    expect(screen.queryByText(/Big empty gaps/)).toBeNull()
  })

  it('Remove section is a red button with its words, the last control for the section, and Undo brings the section back (Phase 30)', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    const sections = () => document.querySelectorAll('[data-section]').length
    const before = sections()
    // A new section has no cars, so removing it is not refused.
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    expect(sections()).toBe(before + 1)
    const controls = screen.getByRole('region', { name: 'Section controls' })
    const remove = within(controls).getByRole('button', { name: 'Remove section' })
    expect(within(controls).getAllByRole('button').at(-1)).toBe(remove)
    expect(remove.textContent).toBe('Remove section')
    await user.click(remove)
    expect(sections()).toBe(before)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(sections()).toBe(before + 1)
  })

  it('on the selected section an arrow moves it one bay and Shift with an arrow changes its size, said politely; each is one Undo step', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await press(user, middle(), '{ArrowDown}')
    expect(said()).toBe('Middle rows moved.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
    await moreRows(user)
    expect(said()).toBe('Middle rows is now 3 rows of 4 bays.')
    expect(screen.getByText('3 rows of 4 bays')).toBeTruthy()
    await press(user, middle(), '{Shift>}{ArrowRight}{/Shift}')
    expect(screen.getByText('3 rows of 5 bays')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByText('3 rows of 4 bays')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByText('2 rows of 4 bays')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('arrow keys do nothing on a section that is not selected (the bays keep their own arrow keys)', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await press(user, middle(), '{ArrowDown}')
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a move onto another section is refused in the notice, and nothing changes', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await press(user, middle(), '{ArrowLeft}')
    expect(await screen.findByText('Left fence is in the way.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('Escape collapses the open sheet', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    screen.getByLabelText('Name').focus()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Show section controls' })).toBeTruthy()
  })

  it('a tap on the empty map puts the section down: the idle hint is back (Phase 28)', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await user.click(document.querySelector('[data-map] svg')!)
    expect(middle().getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(/a block or a section to edit it/)).toBeTruthy()
  })

  it('a tap on a section, a bay or Add section does not put the selection down', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await user.click(middle())
    expect(middle().getAttribute('aria-pressed')).toBe('true')
    await user.click(document.querySelector('[data-bay]')!)
    expect(screen.queryByText(/a block or a section to edit it/)).toBeNull()
  })

  it('Escape on the map puts the selected section down', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(middle())
    await press(user, middle(), '{Escape}')
    expect(middle().getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(/a block or a section to edit it/)).toBeTruthy()
  })

  it('a change that would strand a car is refused, with a link to the car', async () => {
    const user = userEvent.setup()
    await setup('tracy', '/yards/edit?yard=st-david')
    await user.click(middle())
    await press(user, middle(), '{Shift>}{ArrowUp}{/Shift}')
    expect(screen.getByText('2 rows of 3 bays')).toBeTruthy()
    const link = await screen.findByRole('link', { name: 'Open GBA525' })
    expect(link.getAttribute('href')).toContain('car=GBA525')
  })

  it('Close asks first when there are unsaved changes, and Keep editing stays', async () => {
    const user = userEvent.setup()
    const router = await setup('tracy')
    await user.click(middle())
    await moreRows(user)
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
    await moreRows(user)
    await user.click(screen.getByRole('button', { name: /change yard/ }))
    await user.click(screen.getByRole('button', { name: 'St David St' }))
    expect(await screen.findByText('Leave without saving?')).toBeTruthy()
  })

  it('Save sends the draft and says it is saved', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(middle())
    await moreRows(user)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
  })

  it('opens settled (no unsaved change), and Save closes up a wide gap so the editor then shows what the map shows', async () => {
    const user = userEvent.setup()
    const reload = (saved: YardLayout, before: AppState): AppState => ({
      ...before,
      sections: [...before.sections.filter((x) => x.yardId !== saved.yardId), ...saved.sections],
      slots: [...before.slots.filter((x) => x.yardId !== saved.yardId), ...saved.slots],
    })
    await setup('tracy', '/yards/edit?yard=moorhouse', reload)
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    const right = () => screen.getByRole('button', { name: /^Right rows section/ })
    await user.click(right())
    await press(user, right(), '{ArrowRight}{ArrowRight}{ArrowRight}')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
    const sent: YardLayout = save.mock.calls[0][1]
    const middleRight = (s: YardLayout) => {
      const m = s.sections.find((x) => x.prefix === 'M')!
      return m.x + (m.bays - 1) * 28 + 26
    }
    // Pulled back to one section gap (32) from the middle rows, as the map draws it.
    expect(sent.sections.find((x) => x.prefix === 'R')!.x).toBe(middleRight(sent) + 32)
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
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

  describe('someone else saves the yard while it is open here (Phase 37)', () => {
    const WARNING = /^Someone else saved this yard/
    const theirBlock = (s: AppState): AppState => ({ ...s, blocks: [{ id: 'b1', yardId: 'moorhouse', kind: 'building', name: 'Workshop', x: 0, y: 400, w: 80, h: 40 }] })
    const saveButton = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement

    it('an untouched editor takes their layout: nothing to save, no warning, and a later save keeps their block', async () => {
      const user = userEvent.setup()
      await setup('tracy')
      elsewhere(theirBlock)
      expect(await screen.findByRole('button', { name: /^Workshop/ })).toBeTruthy()
      expect(saveButton().disabled).toBe(true)
      expect(screen.queryByText(WARNING)).toBeNull()
      await user.click(middle())
      await moreRows(user)
      await user.click(saveButton())
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      expect((save.mock.calls[0][1] as YardLayout).blocks.map((b) => b.name)).toEqual(['Workshop'])
    })

    it('an edited one keeps the edit and warns; undoing the edit takes their layout', async () => {
      const user = userEvent.setup()
      await setup('tracy')
      await user.click(middle())
      await moreRows(user)
      elsewhere(theirBlock)
      expect(await screen.findByText(WARNING)).toBeTruthy()
      expect(screen.queryByRole('button', { name: /^Workshop/ })).toBeNull()
      expect(saveButton().disabled).toBe(false)
      await user.click(screen.getByRole('button', { name: 'Undo' }))
      expect(await screen.findByRole('button', { name: /^Workshop/ })).toBeTruthy()
      expect(screen.queryByText(WARNING)).toBeNull()
      expect(saveButton().disabled).toBe(true)
    })

    // Someone saved after this screen opened: the yard is at version 2 now, and what this screen opened was version 0.
    const theirSave = (s: AppState): AppState => ({ ...theirBlock(s), yards: s.yards.map((y) => (y.id === 'moorhouse' ? { ...y, version: 2 } : y)) })

    it('saves with the version it opened, so a save made after that is refused, not written over', async () => {
      const user = userEvent.setup()
      await setup('tracy')
      await user.click(middle())
      await moreRows(user)
      elsewhere(theirSave)
      await screen.findByText(WARNING)
      await user.click(saveButton())
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      expect((save.mock.calls[0][1] as YardLayout).version).toBe(YARDS.find((y) => y.id === 'moorhouse')?.version)
    })

    it('says what each choice does, and Save mine anyway sends the version it now sees', async () => {
      const user = userEvent.setup()
      await setup('tracy')
      await user.click(middle())
      await moreRows(user)
      elsewhere(theirSave)
      const warning = await screen.findByRole('alert')
      expect(within(warning).getByText(/Look again drops your changes and shows theirs/)).toBeTruthy()
      await user.click(within(warning).getByRole('button', { name: 'Save mine anyway' }))
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
      expect((save.mock.calls[0][1] as YardLayout).version).toBe(2)
    })

    it('Look again keeps nothing of mine and takes their layout', async () => {
      const user = userEvent.setup()
      await setup('tracy')
      await user.click(middle())
      await moreRows(user)
      elsewhere(theirSave)
      await user.click(await screen.findByRole('button', { name: 'Look again' }))
      expect(await screen.findByRole('button', { name: /^Workshop/ })).toBeTruthy()
      expect(screen.queryByText(WARNING)).toBeNull()
      expect(saveButton().disabled).toBe(true)
      expect(save).not.toHaveBeenCalled()
    })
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

  it("a picked bay's row comes first in the DOM, so Tab and a screen reader reach the Bay name box before the section's controls", async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    const bayName = screen.getByLabelText('Bay name')
    for (const later of [screen.getByLabelText('Name'), screen.getByRole('button', { name: 'Remove section' })]) {
      expect(bayName.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('a bay name with a macron vowel can be typed, shows on the map and saves', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    await user.type(screen.getByLabelText('Bay name'), 'Wāhi')
    expect((screen.getByLabelText('Bay name') as HTMLInputElement).value).toBe('Wāhi')
    expect(screen.getByRole('button', { name: 'Empty, Wāhi (M2-1)' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Saved. The map is updated for everyone.')).toBeTruthy()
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

  it('a bay name of only numbers is refused on screen and blocks Save', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(screen.getByRole('button', { name: /^Empty, middle row 2, bay 1/ }))
    await user.type(screen.getByLabelText('Bay name'), '12')
    expect((await screen.findByRole('alert')).textContent).toBe('A bay name needs at least one letter.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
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

describe('blocks in the editor (Phase 37)', () => {
  const add = (kind: string) => screen.getByRole('button', { name: `Add ${kind}` })
  const block = (name: RegExp | string) => screen.getByRole('button', { name })
  const sent = (): YardLayout => save.mock.calls[0][1]

  it('each palette button adds its block, picked, focused and with its controls open', async () => {
    const user = userEvent.setup()
    await setup('eyad')
    for (const [kind, size] of [['road', '160 by 32'], ['footpath', '160 by 12'], ['building', '80 by 56'], ['fence', '160 by 4']]) {
      await user.click(add(kind))
      const added = block(new RegExp(`^${kind} block, ${size}$`, 'i'))
      expect(added.getAttribute('aria-pressed')).toBe('true')
      expect(document.activeElement).toBe(added)
    }
    const panel = within(screen.getByRole('region', { name: 'Block controls' }))
    expect(panel.getByRole('heading', { name: 'Fence' })).toBeTruthy()
    expect((panel.getByLabelText('Width') as HTMLInputElement).value).toBe('160')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(sent().blocks.map((b) => b.kind)).toEqual(['road', 'footpath', 'building', 'fence'])
    expect(new Set(sent().blocks.map((b) => b.id)).size).toBe(4)
    for (const b of sent().blocks) expect([b.x, b.y, b.w, b.h].every(Number.isInteger)).toBe(true)
  })

  it('arrows move it, Shift and an arrow stretches it, and each is said and is one Undo', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(add('road'))
    await user.keyboard('{ArrowRight}')
    expect(said()).toBe('Road moved.')
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(said()).toBe('Road is now 160 by 36.')
    expect(block('Road block, 160 by 36')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(block('Road block, 160 by 32')).toBeTruthy()
  })

  it('names and sizes by typing: half-typed or bad numbers change nothing, and leaving the box puts the size back', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(add('building'))
    await user.type(screen.getByLabelText('Name'), 'Workshop')
    expect(block('Workshop, Building block, 80 by 56')).toBeTruthy()
    const width = screen.getByLabelText('Width') as HTMLInputElement
    await user.clear(width)
    expect(block('Workshop, Building block, 80 by 56')).toBeTruthy()
    await user.type(width, '3')
    expect(width.getAttribute('aria-invalid')).toBe('true')
    await user.tab()
    expect(width.value).toBe('80')
    await user.clear(width)
    await user.type(width, '120')
    expect(block('Workshop, Building block, 120 by 56')).toBeTruthy()
  })

  it('Remove block takes it off, Undo brings it back, and the yard is then as saved', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(add('fence'))
    await user.click(screen.getByRole('button', { name: 'Remove block' }))
    expect(screen.queryByRole('button', { name: /Fence block/ })).toBeNull()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(block('Fence block, 160 by 4')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('a block with characters the database refuses cannot be saved', async () => {
    const user = userEvent.setup()
    await setup('tracy')
    await user.click(add('road'))
    await user.type(screen.getByLabelText('Name'), 'Gate #1')
    expect(screen.getByRole('alert').textContent).toBe('Block names can only have letters, numbers, spaces and hyphens.')
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
