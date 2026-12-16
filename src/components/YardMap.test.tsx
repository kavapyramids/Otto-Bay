// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, CarDraft, DataStore, Place } from '../data/store.ts'
import { shownStatus } from '../domain/cars.ts'
import { AppProvider } from '../state.tsx'
import { HOLD_MS } from './useHoldDrag.ts'
import YardMap from './YardMap.tsx'

afterEach(cleanup)

// happy-dom has no modal dialogs: showModal just opens it, and close() fires the close event like the browser does.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

/** `named` names bays by code, `who` is the signed-in person. */
function open(entry: string, named: Record<string, string> = {}, who = 'eyad', extra: Partial<DataStore> = {}, props: ComponentProps<typeof YardMap> = {}) {
  const slots = SLOTS.map((b) => (named[b.code] ? { ...b, name: named[b.code] } : b))
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots, cars: CARS, tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  let changed: () => void = () => {}
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  const saved: { key: string; draft: CarDraft }[] = []
  const moves: { rego: string; from: Place; to: Place }[] = []
  const store = {
    load: async () => state,
    subscribe: (cb: () => void) => ((changed = cb), () => {}),
    editCar: async (_staffId: string, key: string, draft: CarDraft) => (saved.push({ key, draft }), state),
    moveCar: async (_staffId: string, rego: string, from: Place, to: Place) => {
      moves.push({ rego, from, to })
      state = { ...state, cars: state.cars.map((c) => (c.rego === rego ? { ...c, ...to } : c)) }
      return state
    },
    ...extra,
  } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[entry]}>
        <YardMap {...props} />
      </MemoryRouter>
    </AppProvider>,
  )
  return {
    saved,
    moves,
    someoneRemoves: (rego: string) => {
      state = { ...state, cars: state.cars.filter((c) => c.rego !== rego) }
      changed()
    },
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

describe('the yard map on every screen', () => {
  beforeEach(() => {
    localStorage.clear()
    window.HTMLElement.prototype.scrollIntoView = () => {}
  })
  afterEach(() => vi.unstubAllGlobals())

  it.each(['phone', 'wide'] as const)('draws the map on a %s, with no list and no swipe hint', async (width) => {
    screenIs(width)
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard map' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Moorhouse yard bays' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Show the yard as' })).toBeNull()
    expect(screen.queryByText(/Swipe it sideways/)).toBeNull()
    for (const name of ['Zoom in', 'Zoom out', 'Show the whole yard']) expect(screen.getByRole('button', { name })).toBeTruthy()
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
    await screen.findByRole('group', { name: 'Moorhouse yard map' })
    await waitFor(() => expect(scrolls.length).toBeGreaterThan(0))
    expect(scrolls.every((o) => o.behavior === behavior)).toBe(true)
  })

  it('puts Edit layout at the end of the yard tabs row (a pencil alone on a phone, still named Edit layout), with no count line above the map and no key under it', async () => {
    screenIs('wide')
    open('/yards?yard=moorhouse')
    await screen.findByRole('group', { name: 'Zoom the map' })
    expect(screen.queryByText(/^\d+ bays?, \d+ cars?, \d+ free$/)).toBeNull()
    expect(screen.queryByRole('list', { name: 'Map key' })).toBeNull()
    const tabs = screen.getByRole('group', { name: 'Pick a yard' })
    const edit = screen.getByRole('link', { name: 'Edit layout' })
    expect(tabs.parentElement?.contains(edit)).toBe(true)
    expect(edit.textContent).toBe('Edit layout')
  })

  it('fades the other cars on the map for a picked status, and rings the marked cars', async () => {
    open('/yards?yard=moorhouse', {}, 'eyad', {}, { only: 'ready', marked: new Set(['GBA101']) })
    const map = await screen.findByRole('group', { name: 'Moorhouse yard map' })
    const bay = (rego: string) => [...map.querySelectorAll('[data-bay]')].find((b) => b.getAttribute('aria-label')?.startsWith(rego))!
    const other = CARS.find((c) => c.yardId === 'moorhouse' && shownStatus(c, []) !== 'ready')!
    expect(bay(other.rego).getAttribute('class')).toContain('opacity-25')
    expect(bay('GBA101').getAttribute('class')).not.toContain('opacity-25')
    expect(map.querySelectorAll('[data-match]')).toHaveLength(1)
    expect(bay('GBA101').querySelector('[data-match]')).toBeTruthy()
  })

  it("a car's pop-up runs Status, Notes and photos, Edit details (folded), then History and Remove car last (Phase 38)", async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
    const details = within(popup).getByRole('heading', { name: 'Edit details' }).closest('details')!
    expect(details.open).toBe(false)
    for (const field of ['Make and model', 'Colour', 'Body type']) expect(details.contains(within(popup).getByLabelText(field))).toBe(true)
    expect(details.contains(within(popup).getByRole('group', { name: 'Where' }))).toBe(true)
    expect(details.contains(within(popup).getByRole('button', { name: 'Save' }))).toBe(true)
    // The Bay control (its choice in words and Choose on a map) spans both columns.
    expect(within(popup).getByRole('group', { name: 'Where' }).className).toContain('sm:col-span-2')
    const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const status = within(popup).getByRole('group', { name: 'Status of GBA202' })
    const notes = await within(popup).findByRole('heading', { name: 'Notes and photos' })
    const history = within(popup).getByRole('link', { name: 'History' })
    const remove = within(popup).getByRole('button', { name: 'Remove car' })
    expect(details.contains(status)).toBe(false)
    expect(follows(status, notes)).toBe(true)
    expect(follows(notes, details)).toBe(true)
    expect(details.contains(notes)).toBe(false)
    expect(follows(details, history)).toBe(true)
    expect(follows(history, remove)).toBe(true)
    // Remove car is the last control in the pop-up.
    const controls = [...popup.querySelectorAll('button, a[href], input, select')].filter((el) => el.closest('[aria-label="Close"]') === null)
    expect(controls[controls.length - 1]).toBe(remove)
  })

  it('every role, sales included, gets the add and move controls and sees the status, and the hint is the same for all', async () => {
    for (const who of ['rosie', 'tracy', 'eyad']) {
      open('/yards?yard=moorhouse&car=GBA202', {}, who)
      const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
      // Sold and Unavailable are switches on the car form (Phase 35): sales and managers can flip them, a groomer sees them greyed.
      expect((within(popup).getByRole('switch', { name: 'Sold' }) as HTMLInputElement).disabled).toBe(who === 'eyad')
      expect(within(within(popup).getByRole('group', { name: 'Status of GBA202' })).getByText('Needs groom')).toBeTruthy()
      expect(within(popup).getByRole('button', { name: 'Remove car' })).toBeTruthy()
      expect(screen.queryByText(/Only groomers/)).toBeNull()
      cleanup()
    }
    open('/yards?yard=moorhouse', {}, 'rosie')
    expect(await screen.findByText(/^(Tap|Click) a bay to add, move or remove a car\.$/)).toBeTruthy()
  })

  it('opens the car in a pop-up named by its heading; closing it puts focus back on the bay', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    await userEvent.click(bay)
    const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
    // The heading takes focus (no keyboard pops up for an existing car).
    await waitFor(() => expect(document.activeElement).toBe(within(popup).getByRole('heading', { name: 'GBA202, bay M1-2' })))
    await userEvent.click(within(popup).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^GBA202, / }))
  })

  it('does not zoom the map when a bay is tapped', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    const box = () => screen.getByRole('group', { name: 'Moorhouse yard map' }).getAttribute('viewBox')!.split(' ').map((n) => Math.round(Number(n)))
    const before = box()
    await userEvent.click(bay)
    await screen.findByRole('dialog')
    expect(box()).toEqual(before)
  })

  it('an empty bay opens "Add a car, bay <code>" with focus on New or used', async () => {
    open('/yards?yard=moorhouse')
    const empty = (await screen.findAllByRole('button', { name: /^Empty, / }))[0]
    await userEvent.click(empty)
    const popup = await screen.findByRole('dialog', { name: /^Add a car, bay [A-Z]+\d*-\d+$/ })
    await waitFor(() => expect(document.activeElement).toBe(within(popup).getByRole('radio', { name: 'New' })))
  })

  // Phase 30: a car has one place for notes, its Notes list. No car form may grow a note box again.
  it('has no note box on Edit details or Move a car here (notes go in Notes); Add a car has Notes for the first one', async () => {
    const noNoteBox = (popup: HTMLElement) => {
      expect(popup.querySelector('[name="note"]')).toBeNull()
      expect(within(popup).queryByLabelText(/^Note \(optional\)$/)).toBeNull()
    }
    open('/yards?yard=moorhouse&car=GBA202')
    noNoteBox(await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' }))
    cleanup()
    open('/yards?yard=moorhouse')
    await userEvent.click((await screen.findAllByRole('button', { name: /^Empty, / }))[0])
    const add = await screen.findByRole('dialog', { name: /^Add a car, / })
    expect(within(add).getByLabelText('Notes')).toBeTruthy()
    expect(within(add).queryByLabelText(/optional/)).toBeNull()
    await userEvent.click(within(add).getByRole('button', { name: 'Move a car here' }))
    await userEvent.click(within(within(add).getByRole('list', { name: 'Cars on the board' })).getAllByRole('button')[0])
    await within(add).findByRole('button', { name: 'Move car' })
    noNoteBox(add)
  })

  it('goes back to Fit when another yard is picked', async () => {
    open('/yards?yard=moorhouse')
    await userEvent.click(await screen.findByRole('button', { name: 'Zoom in' }))
    expect((screen.getByRole('button', { name: 'Show the whole yard' }) as HTMLButtonElement).disabled).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'St David St' }))
    expect((screen.getByRole('button', { name: 'Show the whole yard' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a link with ?car= opens the pop-up on that car', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    expect(await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })).toBeTruthy()
  })

  it('the Close button closes the pop-up and clears the pick', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /^GBA202, / }).getAttribute('aria-pressed')).toBe('false')
  })

  it('a tap on a bay still opens it by keyboard (Enter) as well', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    bay.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })).toBeTruthy()
  })
})

describe('the car pop-up on the yard map', () => {
  it('resets its form when someone else changes the car', async () => {
    const other = open('/yards?yard=moorhouse&car=GBA202')
    const colour = (await screen.findByLabelText('Colour')) as HTMLInputElement
    expect(colour.value).toBe('Red')
    act(() => other.someoneElseSets('GBA202', { colour: 'Blue' }))
    await waitFor(() => expect((screen.getByLabelText('Colour') as HTMLInputElement).value).toBe('Blue'))
  })

  it("shows a refused write inside the pop-up, where the page's banner is hidden", async () => {
    open('/yards?yard=moorhouse&car=GBA202', {}, 'rosie', { setCarFlag: async () => Promise.reject(new Error('That car is on hold.')) })
    const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
    await userEvent.setup({ delay: null }).click(within(popup).getByRole('switch', { name: 'Unavailable' }))
    expect((await within(popup).findByText('That car is on hold.')).getAttribute('role')).toBe('alert')
  })
})

describe('the body type on the car form (Phase 18)', () => {
  const bodyType = async () => (await screen.findByLabelText('Body type')) as HTMLSelectElement
  const optionTexts = (select: HTMLSelectElement) => [...select.options].map((o) => o.text)

  it('starts on Auto, then lists the six types', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    const select = await bodyType()
    expect(select.value).toBe('')
    expect(optionTexts(select)).toEqual(['Auto', 'Hatch', 'Sedan', 'SUV', 'Ute', 'Van', 'People mover'])
  })

  it('reads just "Auto", never a bracketed guess, whatever the make and model', async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    const make = await screen.findByLabelText('Make and model')
    await userEvent.clear(make)
    await userEvent.type(make, 'Ford Ranger')
    expect((await bodyType()).options[0].text).toBe('Auto')
  })

  it('saves a chosen type, and Auto saves null (back to the guess)', async () => {
    const yard = open('/yards?yard=moorhouse&car=GBA202')
    await userEvent.selectOptions(await bodyType(), 'SUV')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(yard.saved.at(-1)?.draft.bodyType).toBe('suv'))
    await userEvent.selectOptions(await bodyType(), 'Auto')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(yard.saved).toHaveLength(2))
    expect(yard.saved[1].draft.bodyType).toBeNull()
  })

  it('shows a stored correction, and resets when someone else changes it', async () => {
    const other = open('/yards?yard=moorhouse&car=GBA202')
    act(() => other.someoneElseSets('GBA202', { bodyType: 'van' }))
    await waitFor(async () => expect((await bodyType()).value).toBe('van'))
    act(() => other.someoneElseSets('GBA202', { bodyType: null }))
    await waitFor(async () => expect((await bodyType()).value).toBe(''))
  })
})

describe('named bays (Phase 28)', () => {
  it('the map and the pop-up show a bay name with its code; unnamed bays read as before', async () => {
    open('/yards?yard=moorhouse&car=GBA202', { 'M1-2': 'Wash', 'M1-3': 'Detail' })
    // The car's pop-up title and place line.
    const popup = await screen.findByRole('dialog', { name: 'GBA202, Wash (M1-2)' })
    expect(within(popup).getAllByText('Moorhouse, Wash (M1-2)').length).toBeGreaterThan(0)
    // The Bay picker: its list's options carry the code when named, the plain words when not, and its map's bays say the same.
    await userEvent.click(within(popup).getByRole('button', { name: 'Choose on a map' }))
    const picker = await screen.findByRole('dialog', { name: 'Choose a bay' })
    const options = within(picker).getAllByRole('option').map((o) => o.textContent)
    expect(options).toContain('Moorhouse, Detail (M1-3)')
    expect(options).toContain('Moorhouse, middle row 1, bay 4')
    expect(within(picker).getByRole('button', { name: 'Moorhouse, Detail (M1-3), free' })).toBeTruthy()
    await userEvent.click(within(picker).getByRole('button', { name: 'Close' }))
    // The map's bays: accessible names.
    expect(screen.getByRole('button', { name: 'Empty, Detail (M1-3)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^GBB404, .*middle row 1, bay 1/ })).toBeTruthy()
  })

  it('a free named bay draws its name instead of its number, fitted to the bay', async () => {
    open('/yards?yard=moorhouse', { 'M1-3': 'Detail', 'M1-4': 'Longest ba' })
    const bay = (await screen.findByRole('button', { name: 'Empty, Detail (M1-3)' })).querySelector('text')!
    expect(bay.textContent).toBe('Detail')
    const long = screen.getByRole('button', { name: 'Empty, Longest ba (M1-4)' }).querySelector('text')!
    expect(long.textContent).toBe('Longest ba')
    // Ten characters shrink to fit the 44 unit side of the bay (about 6.7), a short name keeps the full size.
    expect(Number(long.getAttribute('font-size'))).toBeLessThan(7)
    expect(Number(bay.getAttribute('font-size'))).toBeGreaterThan(Number(long.getAttribute('font-size')))
    // A nose-in bay is 26 across, so its name runs along the long side, turned on its side.
    expect(bay.getAttribute('transform')).toContain('rotate(-90)')
  })

  it('an unnamed free bay is still drawn as its number', async () => {
    open('/yards?yard=moorhouse')
    const bay = (await screen.findAllByRole('button', { name: /^Empty, / }))[0].querySelector('text')!
    expect(bay.textContent).toMatch(/^\d+$/)
    expect(bay.getAttribute('transform')).not.toContain('rotate')
  })
})

describe('what sales see on the map', () => {
  it('can open the layout editor and add or move cars like a groomer (Karlos, 8 Dec 2026)', async () => {
    open('/yards?yard=moorhouse', {}, 'rosie')
    expect(await screen.findByRole('link', { name: 'Edit layout' })).toBeTruthy()
    expect(screen.getByText(/^(Tap|Click) a bay to add, move or remove a car\.$/)).toBeTruthy()
    await userEvent.click((await screen.findAllByRole('button', { name: /^Empty, / }))[0])
    expect(await screen.findByRole('group', { name: 'What to do with this bay' })).toBeTruthy()
  })
})

describe('Move a car here (Phase 28)', () => {
  const emptyBay = async (who = 'eyad') => {
    const yard = open('/yards?yard=moorhouse', { 'M1-3': 'Wash' }, who)
    await userEvent.click(await screen.findByRole('button', { name: 'Empty, Wash (M1-3)' }))
    return yard
  }

  it('offers New car (the form, first) and Move a car here to a groomer', async () => {
    await emptyBay()
    const choice = await screen.findByRole('group', { name: 'What to do with this bay' })
    expect(within(choice).getByRole('button', { name: 'New car' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(choice).getByRole('button', { name: 'Move a car here' })).toBeTruthy()
    expect(screen.getByLabelText('Rego')).toBeTruthy()
  })

  it('offers the same to sales (Karlos, 8 Dec 2026)', async () => {
    await emptyBay('rosie')
    const choice = await screen.findByRole('group', { name: 'What to do with this bay' })
    expect(within(choice).getByRole('button', { name: 'Move a car here' })).toBeTruthy()
  })

  it('lists every car with where it is, and the search filters by rego', async () => {
    await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    const list = await screen.findByRole('list', { name: 'Cars on the board' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(CARS.length)
    expect(within(list).getByRole('button', { name: /GBA202.*Moorhouse, middle row 1, bay 2/ })).toBeTruthy()
    const box = screen.getByLabelText('Find a car by rego')
    await waitFor(() => expect(document.activeElement).toBe(box))
    await userEvent.type(box, 'gb-a202')
    expect(within(screen.getByRole('list', { name: 'Cars on the board' })).getAllByRole('listitem')).toHaveLength(1)
    await userEvent.clear(box)
    await userEvent.type(box, 'ZZZ')
    expect(screen.getByText('No car matches that rego.')).toBeTruthy()
  })

  it('moves the car from the bay it was in to this one, then closes', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await userEvent.click(within(await screen.findByRole('list', { name: 'Cars on the board' })).getByRole('button', { name: /GBA202/ }))
    expect(screen.getByText('Move GBA202 from Moorhouse, middle row 1, bay 2 to Moorhouse, Wash (M1-3)?')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    await waitFor(() => expect(yard.moves).toEqual([{ rego: 'GBA202', from: { yardId: 'moorhouse', slot: 'M1-2' }, to: { yardId: 'moorhouse', slot: 'M1-3' } }]))
    expect(yard.saved).toHaveLength(0)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  const pick = async () => userEvent.click(within(await screen.findByRole('list', { name: 'Cars on the board' })).getByRole('button', { name: /GBA202/ }))

  it('puts focus on the confirm heading after a car is picked, and on the search box after Back', async () => {
    await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await pick()
    const heading = screen.getByRole('heading', { name: /^Move a car to / })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Find a car by rego')))
  })

  it('sends the bay the confirm line named, even if the car has moved since it was picked, so the move is refused', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await pick()
    act(() => yard.someoneElseSets('GBA202', { yardId: 'st-david', slot: 'M1-2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    await waitFor(() => expect(yard.moves[0]?.from).toEqual({ yardId: 'moorhouse', slot: 'M1-2' }))
  })

  it('a car that has gone since it was picked is not saved: a plain message, back to the list', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await pick()
    act(() => yard.someoneRemoves('GBA202'))
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    expect((await screen.findByRole('alert')).textContent).toBe('That car is no longer on the board.')
    expect(screen.getByRole('list', { name: 'Cars on the board' })).toBeTruthy()
    expect(yard.moves).toHaveLength(0)
  })
})

describe('moving a car on the map (Phase 37)', () => {
  const GBA202 = { yardId: 'moorhouse', slot: 'M1-2' }
  beforeEach(() => {
    localStorage.clear()
    window.HTMLElement.prototype.scrollIntoView = () => {}
  })
  afterEach(() => vi.unstubAllGlobals())

  const startMove = async (who = 'rosie', extra: Partial<DataStore> = {}) => {
    const yard = open('/yards?yard=moorhouse&car=GBA202', {}, who, extra)
    await userEvent.click(await screen.findByRole('button', { name: 'Move' }))
    return yard
  }
  const banner = () => screen.queryByText('Pick a bay for GBA202')

  it('Move asks for a bay, then for a yes, and only then saves; focus ends on the new bay', async () => {
    const yard = await startMove()
    await waitFor(() => expect(document.activeElement).toBe(banner()))
    expect(screen.getByRole('button', { name: 'Moorhouse, row 1, bay 4, taken by GBD115' }).getAttribute('aria-disabled')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: 'Moorhouse, row 1, bay 4, taken by GBD115' }))
    await userEvent.click(screen.getByRole('button', { name: "Moorhouse, middle row 1, bay 2, this car's bay" }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }))
    const ask = await screen.findByRole('dialog', { name: 'Move GBA202 from M1-2 to M2-1?' })
    expect(yard.moves).toHaveLength(0)
    await userEvent.click(within(ask).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(yard.moves).toEqual([{ rego: 'GBA202', from: GBA202, to: { yardId: 'moorhouse', slot: 'M2-1' } }]))
    await waitFor(() => expect(document.activeElement?.getAttribute('data-bay')).toBe('M2-1'))
    expect(screen.getByText('GBA202 is now in M2-1.')).toBeTruthy()
    await waitFor(() => expect(banner()).toBeNull())
  })

  it('the yard tabs keep the move going, and the question then names both yards', async () => {
    const yard = await startMove()
    await userEvent.click(screen.getByRole('button', { name: 'St David St' }))
    expect(banner()).toBeTruthy()
    await userEvent.click(await screen.findByRole('button', { name: 'St David St, middle row 1, bay 2, free' }))
    const ask = await screen.findByRole('dialog', { name: 'Move GBA202 from Moorhouse M1-2 to St David St M1-2?' })
    await userEvent.click(within(ask).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(yard.moves[0]?.to).toEqual({ yardId: 'st-david', slot: 'M1-2' }))
  })

  it("Cancel on the question goes back to picking; Escape then ends the move, saves nothing and focuses the car's bay", async () => {
    const yard = await startMove()
    await userEvent.click(screen.getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(banner()).toBeTruthy()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(banner()).toBeNull())
    await waitFor(() => expect(document.activeElement?.getAttribute('data-bay')).toBe('M1-2'))
    expect(screen.getByText('GBA202 was not moved.')).toBeTruthy()
    expect(yard.moves).toHaveLength(0)
  })

  it('closing the question while the move is saving does not say it was not moved', async () => {
    await startMove('rosie', { moveCar: () => new Promise(() => {}) })
    await userEvent.click(screen.getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Move' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('GBA202 was not moved.')).toBeNull()
  })

  it('a refused move keeps asking for a bay, with focus on the banner', async () => {
    await startMove('eyad', { moveCar: async () => Promise.reject(new Error('GBA202 has moved since. Look again.')) })
    await userEvent.click(screen.getByRole('button', { name: 'Moorhouse, middle row 2, bay 1, free' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Move' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(banner()))
  })

  it('says Click on a laptop and Tap on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)', addEventListener: () => {}, removeEventListener: () => {} }))
    open('/yards?yard=moorhouse')
    expect(await screen.findByText('Click a bay to add, move or remove a car.')).toBeTruthy()
  })

  it('a mouse has to rest on a car to lift it; one that moves first leaves the map to pan', async () => {
    open('/yards?yard=moorhouse')
    const bay = await screen.findByRole('button', { name: /^GBA202, / })
    const held = () => document.querySelector('[data-held]')
    const at = { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 10 }
    HTMLElement.prototype.setPointerCapture = () => {}
    vi.useFakeTimers()
    try {
      fireEvent.pointerDown(bay, { ...at, clientX: 10 })
      fireEvent.pointerMove(bay, { ...at, clientX: 40 })
      act(() => void vi.advanceTimersByTime(HOLD_MS))
      expect(held()).toBeNull()
      fireEvent.pointerUp(bay, { ...at, clientX: 40 })
      fireEvent.pointerDown(bay, { ...at, clientX: 10 })
      act(() => void vi.advanceTimersByTime(HOLD_MS))
      expect(held()).not.toBeNull()
      expect(document.querySelector('[data-carried="GBA202"]')).not.toBeNull()
      // Let go where it was: it goes back, and nothing is asked.
      fireEvent.pointerUp(bay, { ...at, clientX: 10 })
      expect(held()).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
