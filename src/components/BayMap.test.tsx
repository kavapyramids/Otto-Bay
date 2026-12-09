// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SECTIONS, SLOTS as SEED_SLOTS } from '../data/seed.ts'
import type { Car, Slot, Task } from '../domain/types.ts'
import BayMap from './BayMap.tsx'

afterEach(cleanup)

const bay = (code: string, x: number, y: number): Slot => ({ yardId: 'y', code, x, y, vertical: false, sectionId: 'main' })
/** Two rows of three: M1-1 M1-2 M1-3 over M2-1 M2-2 M2-3. */
const SLOTS = [bay('M1-1', 0, 0), bay('M1-2', 50, 0), bay('M1-3', 100, 0), bay('M2-1', 0, 30), bay('M2-2', 50, 30), bay('M2-3', 100, 30)]

function show(onPick = vi.fn()) {
  render(
    <div>
      <button>before</button>
      <BayMap slots={SLOTS} cars={[]} tasks={[]} label="Test yard map" picked={null} onPick={onPick} />
      <button>after</button>
    </div>,
  )
  return { onPick, bays: () => screen.getAllByRole('button', { name: /^Empty/ }) }
}

const focused = () => document.activeElement?.getAttribute('data-bay')

describe('keyboard on the drawn yard map', () => {
  it('is one tab stop: only the first bay is tabbable at first, the rest are reachable by arrows', () => {
    const { bays } = show()
    expect(bays().map((b) => b.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1', '-1'])
  })

  it('Tab goes into the map once and the next Tab leaves it', async () => {
    const user = userEvent.setup()
    show()
    screen.getByText('before').focus()
    await user.tab()
    expect(focused()).toBe('M1-1')
    await user.tab()
    // The next stop is the map's own Zoom in button, not another bay.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Zoom in' }))
  })

  it('arrows move to the nearest bay in that direction and stay put at an edge', async () => {
    const user = userEvent.setup()
    show()
    await user.tab() // 'before'
    await user.tab() // first bay
    await user.keyboard('{ArrowRight}')
    expect(focused()).toBe('M1-2')
    await user.keyboard('{ArrowDown}')
    expect(focused()).toBe('M2-2')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(focused()).toBe('M2-1')
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(focused()).toBe('M1-1')
  })

  it('Home and End go to the first and last bay', async () => {
    const user = userEvent.setup()
    show()
    await user.tab()
    await user.tab()
    await user.keyboard('{End}')
    expect(focused()).toBe('M2-3')
    await user.keyboard('{Home}')
    expect(focused()).toBe('M1-1')
  })

  it('the tab stop follows the last focused bay, so Tab comes back to it', async () => {
    const user = userEvent.setup()
    const { bays } = show()
    await user.tab()
    await user.tab()
    await user.keyboard('{ArrowRight}{ArrowDown}')
    await user.tab() // leaves
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Zoom in' }))
    await user.tab({ shift: true })
    expect(focused()).toBe('M2-2')
    expect(bays().map((b) => b.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1', '-1', '0', '-1'])
  })

  it('Enter and Space still pick the focused bay', async () => {
    const user = userEvent.setup()
    const { onPick } = show()
    await user.tab()
    await user.tab()
    await user.keyboard('{ArrowRight}{Enter}')
    expect(onPick).toHaveBeenLastCalledWith(SLOTS[1], undefined)
    await user.keyboard('{ArrowRight} ')
    expect(onPick).toHaveBeenLastCalledWith(SLOTS[2], undefined)
    expect(onPick).toHaveBeenCalledTimes(2)
  })

  it('keeps each bay\'s name and pressed state', () => {
    const { bays } = show()
    expect(bays().map((b) => b.getAttribute('aria-label'))).toContain('Empty, middle row 1, bay 2')
    expect(bays().every((b) => b.getAttribute('aria-pressed') === 'false')).toBe(true)
  })

  it('a click moves the tab stop to the clicked bay', async () => {
    const user = userEvent.setup()
    const { bays } = show()
    await user.click(bays()[3])
    expect(bays().map((b) => b.getAttribute('tabindex'))).toEqual(['-1', '-1', '-1', '0', '-1', '-1'])
  })

  it('does not scroll the page when an arrow is pressed', async () => {
    const user = userEvent.setup()
    show()
    await user.tab()
    await user.tab()
    const press = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    document.activeElement!.dispatchEvent(press)
    expect(press.defaultPrevented).toBe(true)
  })

  it('leaves Ctrl, Alt and Meta with an arrow alone (browser and screen reader shortcuts)', async () => {
    const user = userEvent.setup()
    show()
    await user.tab()
    await user.tab()
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) {
      const press = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, [mod]: true })
      document.activeElement!.dispatchEvent(press)
      expect(press.defaultPrevented, mod).toBe(false)
      expect(focused()).toBe('M1-1')
    }
  })

  it('leaves other keys alone', async () => {
    const user = userEvent.setup()
    const { onPick } = show()
    await user.tab()
    await user.tab()
    for (const key of ['a', 'x', 'PageDown', 'Escape']) {
      const press = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      document.activeElement!.dispatchEvent(press)
      expect(press.defaultPrevented, key).toBe(false)
    }
    expect(focused()).toBe('M1-1')
    expect(onPick).not.toHaveBeenCalled()
  })

  it('describes the keys to a screen reader: on the map, and on the bay Tab lands on until a key is used', async () => {
    const user = userEvent.setup()
    const { bays } = show()
    const hint = screen.getByText(/Arrow keys move between bays/)
    expect(hint.textContent).toBe('Arrow keys move between bays. Home and End go to the first and last bay. Enter or Space opens a bay.')
    expect(hint.className).toContain('sr-only')
    expect(screen.getByRole('group', { name: 'Test yard map' }).getAttribute('aria-describedby')).toBe(hint.id)
    expect(bays()[0].getAttribute('aria-describedby')).toBe(hint.id)
    expect(bays()[1].getAttribute('aria-describedby')).toBeNull()
    // Once the keys are in use it is not read again on every arrow press.
    await user.tab()
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(bays().map((b) => b.getAttribute('aria-describedby'))).toEqual([null, null, null, null, null, null])
    expect(screen.getByRole('group', { name: 'Test yard map' }).getAttribute('aria-describedby')).toBe(hint.id)
  })
})

const PARKED: Car = { rego: 'GBA101', make: 'Toyota Hilux', colour: 'White', yardId: 'y', slot: 'M1-1', status: 'needs_groom' }
const JOB: Task = {
  id: 't1', type: 'Groom car', details: '', rego: 'GBA101', priority: null, startBy: null, doneBy: null, createdBy: 'tracy', createdAt: '2026-12-01T00:00:00Z',
  status: 'queued', startedAt: null, finishedAt: null, finishNote: null, flagged: false, editedAt: null, assignedTo: 'rj', scheduledFor: null,
}
const showCar = (extra: Partial<Parameters<typeof BayMap>[0]> = {}) =>
  render(<BayMap slots={SLOTS} cars={[PARKED]} tasks={[]} label="Test yard map" picked={null} onPick={vi.fn()} {...extra} />)

describe('the new look of the bays', () => {
  it('draws a parked car top-down in its bay, with its rego on it, and no separate icon', () => {
    showCar()
    const bay = screen.getByRole('button', { name: /^GBA101, White ute, middle row 1, bay 1/ })
    expect(bay.querySelector('use[href="#carBody"]')).toBeTruthy()
    expect(bay.querySelector('text')!.textContent).toBe('GBA101')
    expect(document.querySelectorAll('svg[data-shape]').length).toBe(0)
  })

  it('shows the bay number on a free bay and not on a taken one', () => {
    showCar()
    const free = screen.getByRole('button', { name: /^Empty, middle row 1, bay 2/ })
    expect(free.querySelector('text')!.textContent).toBe('2')
    expect(screen.getByRole('button', { name: /^GBA101,/ }).querySelectorAll('text').length).toBe(1)
  })

  it('shows the status as a badge with an icon, so it is never colour alone', () => {
    showCar()
    const bay = screen.getByRole('button', { name: /^GBA101,.*Needs groom/ })
    expect(bay.querySelector('circle')).toBeTruthy()
    expect(bay.querySelector('svg[class*="lucide"], svg')).toBeTruthy()
  })

  it('marks the signed-in groomer\'s own job in the bay\'s name and with a pin', () => {
    showCar({ tasks: [JOB], mine: 'rj' })
    const bay = screen.getByRole('button', { name: /^GBA101,.*, your job$/ })
    expect(bay.querySelector('[data-pin]')).toBeTruthy()
  })

  it('does not mark a job that is someone else\'s, finished, or when nobody is signed in', () => {
    showCar({ tasks: [JOB], mine: 'charlie' })
    expect(screen.getByRole('button', { name: /^GBA101,/ }).getAttribute('aria-label')).not.toContain('your job')
    cleanup()
    showCar({ tasks: [{ ...JOB, status: 'done' }], mine: 'rj' })
    expect(screen.getByRole('button', { name: /^GBA101,/ }).querySelector('[data-pin]')).toBeNull()
    cleanup()
    showCar({ tasks: [JOB] })
    expect(screen.getByRole('button', { name: /^GBA101,/ }).querySelector('[data-pin]')).toBeNull()
  })

  it('draws one ring, above all the bays, for the picked bay (and the bay says it is pressed, not only by colour)', () => {
    showCar({ picked: 'M1-2' })
    const bay = screen.getByRole('button', { name: /^Empty, middle row 1, bay 2/ })
    expect(bay.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /^Empty, middle row 1, bay 3/ }).getAttribute('aria-pressed')).toBe('false')
    const rings = screen.getByRole('group', { name: 'Test yard map' }).querySelectorAll('[data-ring]')
    expect(rings.length).toBe(1)
    expect(rings[0].querySelector('rect')!.getAttribute('x')).toBe(String(Number(bay.querySelector('rect')!.getAttribute('x')) + 1 - 1.6))
  })

  it('names the sections and tags the rows when given the yard\'s sections', () => {
    const sections = SECTIONS.filter((s) => s.yardId === 'moorhouse')
    const slots = SEED_SLOTS.filter((s) => s.yardId === 'moorhouse')
    render(<BayMap slots={slots} sections={sections} cars={[]} tasks={[]} label="Moorhouse yard map" picked={null} onPick={vi.fn()} />)
    const words = [...screen.getByRole('group', { name: 'Moorhouse yard map' }).querySelectorAll('text')].map((t) => t.textContent)
    for (const s of sections) expect(words).toContain(s.name)
    expect(words).toEqual(expect.arrayContaining(['L', 'M1', 'M2', 'R1', 'R2']))
  })

  it('draws bays closer than they are stored when sections are given', () => {
    const sections = SECTIONS.filter((s) => s.yardId === 'moorhouse')
    const slots = SEED_SLOTS.filter((s) => s.yardId === 'moorhouse')
    render(<BayMap slots={slots} sections={sections} cars={[]} tasks={[]} label="Moorhouse yard map" picked={null} onPick={vi.fn()} />)
    const xs = (el: Element) => Number(el.querySelector('rect')!.getAttribute('x'))
    const bays = screen.getAllByRole('button', { name: /^Empty, middle row 1,/ })
    expect(xs(bays[1]) - xs(bays[0])).toBe(28)
  })
})

describe('the editor lot (fill) keeps the zoom buttons', () => {
  it('has Zoom in, Zoom out and the whole-yard button, and Zoom in changes the view', async () => {
    const user = userEvent.setup()
    render(<BayMap fill slots={SLOTS} cars={[]} tasks={[]} label="Fill map" picked={null} onPick={vi.fn()} />)
    const view = () => screen.getByRole('group', { name: 'Fill map' }).getAttribute('viewBox')
    const before = view()
    expect((screen.getByRole('button', { name: 'Zoom out' }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(view()).not.toBe(before)
    await user.click(screen.getByRole('button', { name: 'Show the whole yard' }))
    expect(view()).toBe(before)
    // Only its icon is drawn in the editor; the name is the same.
    expect(screen.queryByText('Whole yard')).toBeNull()
  })
})

describe('touch on the map (Phase 29)', () => {
  it('the map takes every touch on it (one finger pans, two pinch), on the Map page and in the editor', () => {
    showCar()
    render(<BayMap fill slots={SLOTS} cars={[]} tasks={[]} label="Fill map" picked={null} onPick={vi.fn()} />)
    for (const name of ['Test yard map', 'Fill map']) {
      const box = screen.getByRole('group', { name }).closest<HTMLElement>('[data-map]')!
      expect(box.style.touchAction).toBe('none')
    }
  })
})
