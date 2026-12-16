// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import { parkedCount, shownStatus, STATUS_LABEL, STATUS_ORDER } from '../domain/cars.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Yards from './Yards.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
  localStorage.clear()
})

/** Pretends the screen is a laptop, an iPad or a phone (what useMedia asks about width and pointer). */
function screenIs(kind: 'laptop' | 'ipad' | 'phone') {
  const px = { laptop: 1280, ipad: 820, phone: 375 }[kind]
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = Number(/min-width: (\d+)px/.exec(query)?.[1] ?? NaN)
    return { matches: query.includes('pointer: fine') ? kind === 'laptop' : Number.isNaN(min) ? false : px >= min, addEventListener: () => {}, removeEventListener: () => {} }
  })
}

async function show(kind: 'laptop' | 'ipad' | 'phone' = 'laptop') {
  screenIs(kind)
  const cars = [...CARS, { rego: 'GBZ900', make: 'Mazda 3', colour: 'Blue', yardId: null, slot: null, status: 'ready' as const }]
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars, tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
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
  await screen.findByRole('region', { name: 'Yard at a glance' })
}

const everyCar = [...CARS, { rego: 'GBZ900' }].map((c) => c.rego).sort()
/** The sample cars that aren't in a yard, and GBZ900. */
const away = CARS.filter((c) => !c.yardId).length + 1
const panel = (name: RegExp) => screen.getByRole('region', { name })
const regosIn = (el: HTMLElement) => within(el).queryAllByRole('link').map((l) => l.querySelector('span')?.textContent)

describe('the location panels (Phase 37)', () => {
  it('on a laptop: one open panel per yard in map order, then Not in a yard, headed with the car count, every car once', async () => {
    await show()
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    const inYard = (id: string) => CARS.filter((c) => c.yardId === id).length
    expect(heads.filter((h) => /, \d+ cars?$/.test(h!))).toEqual([`Moorhouse, ${inYard('moorhouse')} cars`, `St David St, ${inYard('st-david')} cars`, `Not in a yard, ${away} cars`])
    const all = YARDS.map((y) => panel(new RegExp(`^${y.name}, `))).concat(panel(/^Not in a yard, /)).flatMap(regosIn)
    expect([...all].sort()).toEqual(everyCar)
    // No fold buttons on a laptop: the panels are always open.
    expect(screen.queryByRole('button', { name: /^Moorhouse, / })).toBeNull()
  })

  it('each line reads plate, status icon named by its word, make and model, bay; sorted by bay; Not in a yard says None', async () => {
    await show()
    const moor = panel(/^Moorhouse, /)
    const bays = within(moor).getAllByRole('link').map((l) => l.lastElementChild?.textContent)
    expect(bays).toEqual([...bays].sort((a, b) => a!.localeCompare(b!, undefined, { numeric: true })))
    const line = within(moor).getByRole('link', { name: /GBA101/ })
    expect(line.textContent).toContain('Toyota RAV4')
    expect(line.lastElementChild?.textContent).toBe('L-1')
    const icon = within(line).getByRole('img', { name: 'Ready' })
    expect(icon.getAttribute('title')).toBe('Ready')
    expect(line.textContent).not.toContain('Ready')
    expect(within(within(moor).getByRole('link', { name: /GBA303/ })).getByRole('img', { name: 'Sold, ready for pickup' })).toBeTruthy()
    const away = within(panel(/^Not in a yard, /)).getByRole('link', { name: /GBZ900/ })
    expect(away.lastElementChild?.textContent).toBe('None')
    expect(within(within(panel(/^St David St, /)).getByRole('link', { name: /GBA525/ })).getByRole('img', { name: 'Unavailable' })).toBeTruthy()
    expect(screen.queryByText('On hold')).toBeNull()
  })

  it('a line opens the car on the map, in its own yard', async () => {
    await show()
    const link = within(panel(/^St David St, /)).getByRole('link', { name: /GBC727/ })
    expect(link.getAttribute('href')).toBe('/yards?yard=st-david&car=GBC727')
    expect(within(panel(/^Not in a yard, /)).getByRole('link', { name: /GBZ900/ }).getAttribute('href')).toBe('/yards?car=GBZ900')
  })

  it('on a phone the panels start shut with the free bays in the heading and the count beside it; a press opens one', async () => {
    const user = userEvent.setup()
    await show('phone')
    const heading = screen.getByRole('button', { name: /^Moorhouse, \d+ free/ })
    expect(heading.getAttribute('aria-expanded')).toBe('false')
    expect(heading.textContent).toMatch(/^Moorhouse, \d+ free \d+ cars?$/)
    expect(screen.queryByRole('link', { name: /GBA101/ })).toBeNull()
    expect(screen.getByRole('button', { name: `Not in a yard ${away} cars` })).toBeTruthy()
    await user.click(heading)
    expect(heading.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: /GBA101/ })).toBeTruthy()
    await user.click(heading)
    expect(screen.queryByRole('link', { name: /GBA101/ })).toBeNull()
  })

  it('on an iPad the panels are open, with fold buttons', async () => {
    await show('ipad')
    const heading = screen.getByRole('button', { name: /^Moorhouse, \d+ free/ })
    expect(heading.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: /GBA101/ })).toBeTruthy()
  })

  it('has no By status or By location switch and no key under the map', async () => {
    await show()
    expect(screen.queryByRole('group', { name: 'Sort the cars' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Map key' })).toBeNull()
    expect(localStorage.getItem('gb-map-sort')).toBeNull()
  })
})

describe('Yard at a glance and the status buttons (Phase 37)', () => {
  const key = () => screen.getByRole('group', { name: 'Show cars by status' })

  it('lists each yard bar, then every status with its count over all cars (Not in a yard too), All cars last on a laptop', async () => {
    await show()
    const card = screen.getByRole('region', { name: 'Yard at a glance' })
    for (const y of YARDS) {
      const bays = SLOTS.filter((s) => s.yardId === y.id)
      const used = parkedCount(bays, CARS.filter((c) => c.yardId === y.id))
      expect(within(card).getByText(`${bays.length - used} free of ${bays.length}`)).toBeTruthy()
    }
    const names = within(key()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    const cars = [...CARS, { rego: 'GBZ900', make: 'Mazda 3', colour: 'Blue', yardId: null, slot: null, status: 'ready' as const }]
    const count = (s: string) => cars.filter((c) => shownStatus(c, []) === s).length
    expect(names).toEqual([...STATUS_ORDER.map((s) => `${STATUS_LABEL[s]}, ${count(s)} ${count(s) === 1 ? 'car' : 'cars'}`), `All cars, ${cars.length} cars`])
    expect(within(key()).getByRole('button', { name: /^All cars/ }).getAttribute('aria-pressed')).toBe('true')
    expect(within(card).getByText('Click a status to show those cars.')).toBeTruthy()
  })

  it('on a phone All cars comes first and the line says Tap', async () => {
    await show('phone')
    expect(within(key()).getAllByRole('button')[0].getAttribute('aria-label')).toMatch(/^All cars/)
    expect(screen.getByText('Tap a status to show those cars.')).toBeTruthy()
  })

  it('a status shows only its cars in the panels and fades the others on the map; counts stay; All cars brings everything back', async () => {
    const user = userEvent.setup()
    await show()
    const before = within(key()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))
    await user.click(within(key()).getByRole('button', { name: /^Ready, / }))
    expect(within(key()).getByRole('button', { name: /^Ready, / }).getAttribute('aria-pressed')).toBe('true')
    expect(within(key()).getByRole('button', { name: /^All cars/ }).getAttribute('aria-pressed')).toBe('false')
    const shown = [...YARDS.map((y) => panel(new RegExp(`^${y.name}, `))), panel(/^Not in a yard, /)].flatMap(regosIn).sort()
    expect(shown).toEqual([...CARS.filter((c) => shownStatus(c, []) === 'ready').map((c) => c.rego), 'GBZ900'].sort())
    expect(within(key()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(before)
    const map = screen.getByRole('group', { name: 'Moorhouse yard map' })
    expect(map.querySelector('[data-bay][aria-label^="GBA202"]')?.getAttribute('class')).toContain('opacity-25')
    // A second press on the same status, or All cars, clears it, and it never leaves the page.
    await user.click(within(key()).getByRole('button', { name: /^All cars/ }))
    expect(within(key()).getByRole('button', { name: /^All cars/ }).getAttribute('aria-pressed')).toBe('true')
    expect(map.querySelector('[data-bay][aria-label^="GBA202"]')?.getAttribute('class')).not.toContain('opacity-25')
    expect(regosIn(panel(/^Moorhouse, /))).toContain('GBA202')
  })

  it('has no status pop-up', async () => {
    const user = userEvent.setup()
    await show()
    await user.click(within(key()).getByRole('button', { name: /^Ready, / }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('explains the pin on a car, for a signed-in person', async () => {
    await show()
    expect(screen.getByText('Pin on a car: your job')).toBeTruthy()
  })
})

describe('search on the Map (Phase 37)', () => {
  const box = () => screen.getByRole('searchbox', { name: 'Find a car by rego or stock number' })

  it('filters the panels as you type and rings the matches on the map', async () => {
    const user = userEvent.setup()
    await show()
    await user.type(box(), 'gba2')
    expect(regosIn(panel(/^Moorhouse, /))).toEqual(['GBA202'])
    expect(regosIn(panel(/^St David St, /))).toEqual([])
    expect(within(panel(/^St David St, /)).getByText('None.')).toBeTruthy()
    const map = screen.getByRole('group', { name: 'Moorhouse yard map' })
    expect(map.querySelectorAll('[data-match]')).toHaveLength(1)
    expect(map.querySelector('[data-bay][aria-label^="GBA202"] [data-match]')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear the search' }))
    expect(map.querySelectorAll('[data-match]')).toHaveLength(0)
    expect(regosIn(panel(/^Moorhouse, /))).toContain('GBA101')
  })

  it('lists matches under the box; picking one opens that car in its own yard and clears the search', async () => {
    const user = userEvent.setup()
    await show()
    await user.type(screen.getByRole('searchbox'), 'GBC7')
    const pick = within(screen.getByRole('list', { name: 'Matching cars' })).getByRole('link', { name: /GBC727/ })
    expect(pick.getAttribute('href')).toBe('/yards?yard=st-david&car=GBC727')
    await user.click(pick)
    expect((box() as HTMLInputElement).value).toBe('')
  })

  it('a stock number is found too, and a miss is one plain line instead of the panels', async () => {
    const user = userEvent.setup()
    await show()
    await user.type(screen.getByRole('searchbox'), 'zz 9')
    expect(screen.getByRole('status').textContent).toBe('No car matches zz 9.')
    expect(screen.queryByRole('region', { name: /^Moorhouse, / })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Matching cars' })).toBeNull()
  })
})

