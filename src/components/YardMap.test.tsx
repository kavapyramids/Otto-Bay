// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import type { Car } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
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
function open(entry: string, named: Record<string, string> = {}, who = 'eyad', extra: Partial<DataStore> = {}) {
  const slots = SLOTS.map((b) => (named[b.code] ? { ...b, name: named[b.code] } : b))
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots, cars: CARS, tasks: [], log: [], photos: [] }
  let changed: () => void = () => {}
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const saved: Car[] = []
  const store = {
    load: async () => state,
    subscribe: (cb: () => void) => ((changed = cb), () => {}),
    saveCar: async (_staffId: string, car: Car) => (saved.push(car), state),
    ...extra,
  } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[entry]}>
        <YardMap />
      </MemoryRouter>
    </AppProvider>,
  )
  return {
    saved,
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
    expect(await screen.findByRole('heading', { name: 'GBA202, bay M1-2' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /GBA202/ }).getAttribute('aria-pressed')).toBe('true')
    // An empty bay opens the add form.
    await userEvent.click(screen.getAllByText('Empty')[0].closest('button')!)
    expect(await screen.findByRole('heading', { name: /^Add a car, bay / })).toBeTruthy()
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
    for (const name of ['Zoom in', 'Zoom out', 'Show the whole yard']) expect(screen.getByRole('button', { name })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('group', { name: 'Moorhouse yard bays' })).toBeTruthy()
  })

  it('shows the yard bay and car count beside Map and List, and Edit layout in the yard tabs row (Phase 30)', async () => {
    screenIs('wide')
    open('/yards?yard=moorhouse')
    await screen.findByRole('group', { name: 'Zoom the map' })
    expect(screen.getByText(/^\d+ bays?, \d+ cars?, \d+ free$/)).toBeTruthy()
    const tabs = screen.getByRole('group', { name: 'Pick a yard' })
    expect(tabs.parentElement?.contains(screen.getByRole('link', { name: 'Edit layout' }))).toBe(true)
  })

  it('shows the map key as a plain row under the map, not a fold, with no Key title and no per-yard car lines (Phase 31)', async () => {
    open('/yards?yard=moorhouse')
    await screen.findByRole('group', { name: 'Moorhouse yard map' })
    const key = screen.getByRole('list', { name: 'Map key' })
    expect(key.closest('details')).toBeNull()
    expect(within(key).getByText('Ready')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Key' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Cars in each yard' })).toBeNull()
  })

  it("a car's pop-up runs Status and Cleaned, Edit details (open), Notes, then History and Remove car last (Phase 30)", async () => {
    open('/yards?yard=moorhouse&car=GBA202')
    const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
    const details = within(popup).getByRole('heading', { name: 'Edit details' }).closest('details')!
    expect(details.open).toBe(true)
    for (const field of ['Make and model', 'Colour', 'Body type']) expect(details.contains(within(popup).getByLabelText(field))).toBe(true)
    expect(details.contains(within(popup).getByRole('group', { name: 'Bay' }))).toBe(true)
    expect(details.contains(within(popup).getByRole('button', { name: 'Save' }))).toBe(true)
    // The Bay control (its choice in words and Choose on a map) spans both columns.
    expect(within(popup).getByRole('group', { name: 'Bay' }).className).toContain('sm:col-span-2')
    const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    const status = within(popup).getByRole('group', { name: 'Status of GBA202' })
    const cleaned = within(popup).getByRole('button', { name: 'Cleaned' })
    const notes = await within(popup).findByRole('heading', { name: 'Notes' })
    const history = within(popup).getByRole('link', { name: 'History' })
    const remove = within(popup).getByRole('button', { name: 'Remove car' })
    for (const first of [status, cleaned]) {
      expect(details.contains(first)).toBe(false)
      expect(follows(first, details)).toBe(true)
    }
    expect(follows(details, notes)).toBe(true)
    expect(details.contains(notes)).toBe(false)
    expect(follows(notes, history)).toBe(true)
    expect(follows(history, remove)).toBe(true)
    // Remove car is the last control in the pop-up.
    const controls = [...popup.querySelectorAll('button, a[href], input, select')].filter((el) => el.closest('[aria-label="Close"]') === null)
    expect(controls[controls.length - 1]).toBe(remove)
  })

  it('keeps a remembered List choice', async () => {
    localStorage.setItem('gb-yard-view', 'list')
    open('/yards?yard=moorhouse')
    expect(await screen.findByRole('group', { name: 'Moorhouse yard bays' })).toBeTruthy()
  })

  it('every role, sales included, gets the add, move and status controls, and the hint is the same for all', async () => {
    for (const who of ['rosie', 'tracy', 'eyad']) {
      open('/yards?yard=moorhouse&car=GBA202', {}, who)
      const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
      expect(within(popup).getByRole('button', { name: 'Sold' })).toBeTruthy()
      expect(within(popup).getByRole('button', { name: 'Remove car' })).toBeTruthy()
      expect(screen.queryByText(/Only groomers/)).toBeNull()
      cleanup()
    }
    open('/yards?yard=moorhouse', {}, 'rosie')
    expect(await screen.findByText('Tap a bay to add, move or remove a car.')).toBeTruthy()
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

  it('an empty bay opens "Add a car, bay <code>" with focus on Rego', async () => {
    open('/yards?yard=moorhouse')
    const empty = (await screen.findAllByRole('button', { name: /^Empty, / }))[0]
    await userEvent.click(empty)
    const popup = await screen.findByRole('dialog', { name: /^Add a car, bay [A-Z]+\d*-\d+$/ })
    await waitFor(() => expect(document.activeElement).toBe(within(popup).getByLabelText('Rego')))
  })

  // Phase 30: a car has one place for notes, its Notes list. No car form may grow a note box again.
  it('has no note box on Edit details, Add a car or Move a car here (notes go in Notes)', async () => {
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
    noNoteBox(add)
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
    const colour = (await screen.findByLabelText('Colour')) as HTMLSelectElement
    expect(colour.value).toBe('Red')
    act(() => other.someoneElseSets('GBA202', { colour: 'Blue' }))
    await waitFor(() => expect((screen.getByLabelText('Colour') as HTMLSelectElement).value).toBe('Blue'))
  })

  it("shows a refused write inside the pop-up, where the page's banner is hidden", async () => {
    open('/yards?yard=moorhouse&car=GBA202', {}, 'eyad', { setCarStatus: async () => Promise.reject(new Error('That car is on hold.')) })
    const popup = await screen.findByRole('dialog', { name: 'GBA202, bay M1-2' })
    await userEvent.setup({ delay: null }).click(within(popup).getByRole('button', { name: 'Sold' }))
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
    await waitFor(() => expect(yard.saved.at(-1)?.bodyType).toBe('suv'))
    await userEvent.selectOptions(await bodyType(), 'Auto')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(yard.saved).toHaveLength(2))
    expect(yard.saved[1].bodyType).toBeNull()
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
  it('the list, the map and the pop-up show a bay name with its code; unnamed bays read as before', async () => {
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

  it('the list shows the name with the code', async () => {
    localStorage.setItem('gb-yard-view', 'list')
    open('/yards?yard=moorhouse', { 'M1-3': 'Detail' })
    expect(await screen.findByRole('button', { name: /Detail \(M1-3\)/ })).toBeTruthy()
    localStorage.removeItem('gb-yard-view')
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
    expect(screen.getByText('Tap a bay to add, move or remove a car.')).toBeTruthy()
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

  it('saves the car with only its yard and bay changed, then closes', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await userEvent.click(within(await screen.findByRole('list', { name: 'Cars on the board' })).getByRole('button', { name: /GBA202/ }))
    expect(screen.getByText('Move GBA202 from Moorhouse, middle row 1, bay 2 to Moorhouse, Wash (M1-3)?')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    await waitFor(() => expect(yard.saved).toHaveLength(1))
    const before = CARS.find((c) => c.rego === 'GBA202')!
    expect(yard.saved[0]).toEqual({ ...before, yardId: 'moorhouse', slot: 'M1-3' })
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

  it('saves the car as the board has it now, with only its yard and bay changed', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await pick()
    act(() => yard.someoneElseSets('GBA202', { colour: 'Blue', status: 'ready' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    await waitFor(() => expect(yard.saved).toHaveLength(1))
    const now = { ...CARS.find((c) => c.rego === 'GBA202')!, colour: 'Blue', status: 'ready' }
    expect(yard.saved[0]).toEqual({ ...now, yardId: 'moorhouse', slot: 'M1-3' })
  })

  it('a car that has gone since it was picked is not saved: a plain message, back to the list', async () => {
    const yard = await emptyBay()
    await userEvent.click(await screen.findByRole('button', { name: 'Move a car here' }))
    await pick()
    act(() => yard.someoneRemoves('GBA202'))
    await userEvent.click(screen.getByRole('button', { name: 'Move car' }))
    expect((await screen.findByRole('alert')).textContent).toBe('That car is no longer on the board.')
    expect(screen.getByRole('list', { name: 'Cars on the board' })).toBeTruthy()
    expect(yard.saved).toHaveLength(0)
  })
})
