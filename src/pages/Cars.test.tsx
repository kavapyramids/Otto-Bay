// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import type { CarLatest, CarPanelNote } from '../domain/carNotes.ts'
import { COLUMN_LABEL, CAR_COLUMNS } from '../domain/carsTable.ts'
import type { Car } from '../domain/types.ts'
import { carPlace } from '../lib/slots.ts'
import { AppProvider } from '../state.tsx'
import Cars from './Cars.tsx'

const car = (rego: string, more: Partial<Car> = {}): Car => ({ rego, make: 'Toyota Corolla', colour: 'White', yardId: 'moorhouse', slot: 'L-1', status: 'needs_groom', ...more })

const CARS: Car[] = [
  car('GBA101', { colour: 'White', slot: 'L-1', changedAt: '2026-12-15T09:10:00+13:00', bodyType: 'hatch', stockNo: '40101' }),
  car('GBA104', { colour: 'Red', slot: 'L-2', changedAt: '2026-12-15T07:50:00+13:00', soldAt: '2026-12-12T10:00:00+13:00', status: 'ready' }),
  car('GBA106', { colour: 'Black', slot: 'L-3', changedAt: '2026-12-14T11:00:00+13:00', unavailable: true }),
  car('40217', { registered: false, stockNo: '40217', colour: 'Grey', slot: null, yardId: null, changedAt: '2026-12-14T16:20:00+13:00' }),
]
const GONE: Car[] = [car('GBA115', { colour: 'Blue', yardId: null, slot: null, changedAt: '2026-12-05T11:30:00+13:00', soldAt: '2026-12-03T10:00:00+13:00', pickedUpAt: '2026-12-05T11:00:00+13:00' })]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

const LATEST: CarLatest[] = [
  { rego: 'GBA101', source: 'handover', jobType: 'Groom car', body: 'Keys are at the front desk.', authorName: 'Eyad', at: '2026-12-15T09:10:00+13:00', photoPath: 'j1/new.jpg', photoBucket: 'job-photos', photoCount: 3 },
  // A car with a photo and no note: Notes stays blank, the Photo cell still shows.
  { rego: 'GBA106', source: null, jobType: null, body: null, authorName: null, at: null, photoPath: 'n1/a.jpg', photoBucket: 'car-note-photos', photoCount: 1 },
]
const PANEL: CarPanelNote[] = ['j1/new.jpg', 'j1/old.jpg'].map((path, i) => ({ source: 'finish', id: `j${i}`, jobId: `j${i}`, jobType: 'Groom car', body: null, authorName: 'Eyad', mine: false, at: '2026-12-1' + (5 - i) + 'T09:00:00+13:00', photoPaths: [path], photoAddedBy: ['Eyad'] }))

interface Opts {
  who?: string
  markAlreadyGroomed?: (staffId: string, rego: string) => Promise<AppState>
  wide?: boolean
  saved?: string[] | null
  setCarColumns?: (staffId: string, cols: string[]) => Promise<void>
}

function open({ who = 'rosie', markAlreadyGroomed, wide = true, saved = null, setCarColumns = async () => {} }: Opts = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide && query.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }))
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [], blocks: [], goneCars: GONE, handovers: [], colours: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const calls: string[][] = []
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    carColumns: async () => saved,
    setCarColumns: async (id: string, cols: string[]) => {
      await setCarColumns(id, cols)
      calls.push(cols)
    },
    carPanelLatest: async () => LATEST,
    carPanelNotes: async () => PANEL,
    photoUrls: async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])),
    carNotePhotoUrls: async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`])),
    markAlreadyGroomed: markAlreadyGroomed ?? (async () => state),
  } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={['/cars']}>
        <Where />
        <Routes>
          <Route path="/cars" element={<Cars />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  )
  return calls
}

const headings = () => screen.getAllByRole('columnheader').map((h) => h.textContent)
const rowOrder = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0]?.textContent)

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

describe('the Cars table', () => {
  it('has the nine columns in order, a count line, and cars on a yard before cars picked up', async () => {
    open()
    await screen.findByRole('table')
    expect(headings()).toEqual(CAR_COLUMNS.map((c) => COLUMN_LABEL[c]))
    expect(screen.getByText('5 cars, 1 sold and picked up')).toBeTruthy()
    expect(rowOrder()).toEqual(['GBA101', 'GBA104', '40217', 'GBA106', 'GBA115'].map((r) => (r === '40217' ? 'Stock40217' : r)))
  })

  it('draws a car with no rego as a Stock plate, and fills the stock number column from it', async () => {
    open()
    const row = (await screen.findAllByRole('row')).find((r) => /Stock40217/.test(r.textContent ?? '')) as HTMLElement
    const cells = within(row).getAllByRole('cell')
    expect(cells[0]?.textContent).toBe('Stock40217')
    expect(cells[1]?.textContent).toBe('40217')
  })

  it('says where each car is: the bay, Not in a yard, or when it was picked up', async () => {
    open()
    const rows = await screen.findAllByRole('row')
    const where = (rego: RegExp) => within(rows.find((r) => rego.test(r.textContent ?? '')) as HTMLElement).getAllByRole('cell')[8]?.textContent
    expect(where(/GBA101/)).toBe(carPlace(CARS[0] as Car, YARDS, SLOTS))
    expect(where(/Stock40217/)).toBe('Not in a yard')
    expect(where(/GBA115/)).toBe('Picked up 5 Dec')
  })

  it('puts the Sold or Unavailable tag, the sold line and the newest note in Notes', async () => {
    open()
    const rows = await screen.findAllByRole('row')
    const notes = (rego: RegExp) => within(rows.find((r) => rego.test(r.textContent ?? '')) as HTMLElement).getAllByRole('cell')[6]?.textContent
    expect(notes(/GBA101/)).toBe('Keys are at the front desk.Handed over, Eyad')
    expect(notes(/GBA104/)).toBe('SoldSold 12 Dec, waiting for pickup')
    expect(notes(/GBA106/)).toBe('Unavailable')
    expect(notes(/GBA115/)).toBe('SoldSold 3 Dec')
    expect(notes(/Stock40217/)).toContain('None')
  })

  it('shows a small preview of the newest photo with a count, and the Photo heading does not sort', async () => {
    open()
    const rows = await screen.findAllByRole('row')
    const photo = (rego: RegExp) => within(rows.find((r) => rego.test(r.textContent ?? '')) as HTMLElement).getAllByRole('cell')[7] as HTMLElement
    expect(within(photo(/GBA101/)).getByRole('button', { name: 'Open 3 photos of GBA101' }).textContent).toBe('3')
    expect(within(photo(/GBA106/)).getByRole('button', { name: 'Open the photo of GBA106' })).toBeTruthy()
    expect(photo(/GBA104/).textContent).toContain('None')
    expect(within(screen.getByRole('columnheader', { name: 'Photo' })).queryByRole('button')).toBeNull()
  })

  it('opens the car\'s photos from a tap on its photo, not its panel, and gives focus back', async () => {
    const user = userEvent.setup()
    open()
    const button = await screen.findByRole('button', { name: 'Open 3 photos of GBA101' })
    await user.click(button)
    const viewer = await screen.findByRole('dialog', { name: 'GBA101, photo 1 of 2' })
    expect(screen.getByTestId('where').textContent).toBe('/cars')
    expect(within(viewer).getByText('From a Groom job, Eyad')).toBeTruthy()
    await user.click(within(viewer).getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('dialog', { name: 'GBA101, photo 2 of 2' })).toBeTruthy()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(button)
  })

  it('offers Already groomed to managers only, on a car that needs its groom, and asks before it changes anything', async () => {
    const user = userEvent.setup()
    const markAlreadyGroomed = vi.fn(async () => ({}) as AppState)
    open({ who: 'tracy', markAlreadyGroomed })
    const buttons = await screen.findAllByRole('button', { name: /^Already groomed:/ })
    // GBA104 is ready, GBA115 has been picked up: neither is offered.
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Already groomed: GBA101', 'Already groomed: Stock 40217', 'Already groomed: GBA106'])
    await user.click(buttons[0] as HTMLElement)
    const ask = await screen.findByRole('dialog', { name: 'Already groomed?' })
    expect(within(ask).getByText(/has had its arrival groom/)).toBeTruthy()
    expect(markAlreadyGroomed).not.toHaveBeenCalled()
    await user.click(within(ask).getByRole('button', { name: 'Yes, already groomed' }))
    await waitFor(() => expect(markAlreadyGroomed).toHaveBeenCalledWith('tracy', 'GBA101'))
  })

  it('does not offer Already groomed to sales', async () => {
    open()
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /^Already groomed:/ })).toBeNull()
  })

  it('sorts when a heading is clicked and reverses on the second click, with aria-sort on the heading', async () => {
    const user = userEvent.setup()
    open()
    await screen.findByRole('table')
    const colour = screen.getByRole('columnheader', { name: 'Colour' })
    expect(colour.getAttribute('aria-sort')).toBe('none')
    await user.click(within(colour).getByRole('button'))
    expect(colour.getAttribute('aria-sort')).toBe('ascending')
    expect(rowOrder()[0]).toBe('GBA106')
    await user.click(within(colour).getByRole('button'))
    expect(colour.getAttribute('aria-sort')).toBe('descending')
    expect(rowOrder()[0]).toBe('GBA101')
  })

  it('filters by rego or stock number', async () => {
    const user = userEvent.setup()
    open()
    await user.type(await screen.findByRole('searchbox', { name: 'Search cars' }), '402')
    expect(rowOrder()).toEqual(['Stock40217'])
    expect(screen.getByText('1 car, 0 sold and picked up')).toBeTruthy()
    await user.clear(screen.getByRole('searchbox', { name: 'Search cars' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search cars' }), 'zzz')
    expect(screen.getByText('No car matches "zzz".')).toBeTruthy()
  })

  it('opens the car on the Map from a click or Enter on its row, and History for a car picked up', async () => {
    const user = userEvent.setup()
    open()
    const rows = await screen.findAllByRole('row')
    await user.click(rows.find((r) => /GBA104/.test(r.textContent ?? '')) as HTMLElement)
    expect(screen.getByTestId('where').textContent).toBe('/yards?car=GBA104')
    cleanup()
    open()
    const again = await screen.findAllByRole('row')
    const stock = again.find((r) => /Stock40217/.test(r.textContent ?? '')) as HTMLElement
    stock.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByTestId('where').textContent).toBe('/yards?car=40217')
    cleanup()
    open()
    const gone = (await screen.findAllByRole('row')).find((r) => /GBA115/.test(r.textContent ?? '')) as HTMLElement
    await user.click(gone)
    expect(screen.getByTestId('where').textContent).toBe('/history?rego=GBA115')
  })

  it('opens the Add a car form in a panel from the Add a car button, and Cancel closes it', async () => {
    const user = userEvent.setup()
    open()
    const button = await screen.findByRole('button', { name: 'Add a car' })
    await user.click(button)
    const panel = await screen.findByRole('dialog', { name: 'Add a car' })
    expect(within(panel).getByRole('form', { name: 'Add a car' })).toBeTruthy()
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a car' })).toBeNull())
    expect(document.activeElement).toBe(button)
  })
})

describe('the column chooser', () => {
  it('shows only the saved columns, in page order', async () => {
    open({ saved: ['where', 'rego'] })
    await screen.findByRole('table')
    expect(headings()).toEqual(['Rego', 'Where'])
  })

  it('opens from the Columns button, saves a change on the account and says so', async () => {
    const user = userEvent.setup()
    const calls = open()
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const dialog = screen.getByRole('dialog', { name: 'Columns' })
    expect(within(dialog).getByText('Saved on your account, so it follows you to any device.')).toBeTruthy()
    await user.click(within(dialog).getByRole('checkbox', { name: 'Body type' }))
    await waitFor(() => expect(headings()).not.toContain('Body type'))
    expect(calls[0]).toEqual(CAR_COLUMNS.filter((c) => c !== 'body'))
  })

  it('opens from a right-click on a heading, closes on Escape and gives focus back to the heading', async () => {
    const user = userEvent.setup()
    open()
    await screen.findByRole('table')
    const button = within(screen.getByRole('columnheader', { name: 'Status' })).getByRole('button')
    await user.pointer({ keys: '[MouseRight]', target: button })
    const dialog = screen.getByRole('dialog', { name: 'Columns' })
    expect(document.activeElement).toBe(within(dialog).getAllByRole('checkbox')[0])
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('keeps at least one column', async () => {
    const user = userEvent.setup()
    open({ saved: ['rego'] })
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(screen.getByRole('checkbox', { name: 'Rego' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Pick at least one column.')
    expect(headings()).toEqual(['Rego'])
  })

  it('shows the refusal and keeps the previous choice when a save fails', async () => {
    const user = userEvent.setup()
    open({
      setCarColumns: async () => {
        throw Object.assign(new Error('Pick at least one column.'), { code: 'P0001' })
      },
    })
    await screen.findByRole('table')
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(screen.getByRole('checkbox', { name: 'Colour' }))
    expect((await screen.findByRole('alert')).textContent).toBeTruthy()
    expect(headings()).toContain('Colour')
    expect((screen.getByRole('checkbox', { name: 'Colour' }) as HTMLInputElement).checked).toBe(true)
  })

  it('drops a sort on a column that is hidden', async () => {
    const user = userEvent.setup()
    open()
    await screen.findByRole('table')
    await user.click(within(screen.getByRole('columnheader', { name: 'Colour' })).getByRole('button'))
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(screen.getByRole('checkbox', { name: 'Colour' }))
    await waitFor(() => expect(headings()).not.toContain('Colour'))
    expect(screen.getAllByRole('columnheader').every((h) => h.getAttribute('aria-sort') === 'none')).toBe(true)
  })
})

describe('the Cars cards on a phone', () => {
  it('shows a card for each car, with the plate and status on top, and the same search and Columns button', async () => {
    const user = userEvent.setup()
    open({ wide: false, saved: ['rego', 'colour', 'status', 'where'] })
    const list = await screen.findByRole('list')
    expect(screen.queryByRole('table')).toBeNull()
    const cards = within(list).getAllByRole('listitem')
    expect(cards).toHaveLength(5)
    expect(cards[0]?.textContent).toContain('GBA101')
    expect(cards[0]?.textContent).toContain('Colour:White')
    expect(cards[0]?.textContent).toContain('Where:')
    expect(cards[0]?.textContent).not.toContain('Body type')
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const sheet = screen.getByRole('dialog', { name: 'Columns' })
    expect(within(sheet).getByRole('button', { name: 'Done' })).toBeTruthy()
    await user.click(within(sheet).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(list).getAllByRole('button')[0] as HTMLElement)
    expect(screen.getByTestId('where').textContent).toBe('/yards?car=GBA101')
  })
})
