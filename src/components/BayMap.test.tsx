// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Slot } from '../domain/types.ts'
import type { Car } from '../domain/types.ts'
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

/** happy-dom has no layout: give the map's box a width so the icons' size threshold can be worked out. */
function withBoxWidth(px: number) {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => px })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => px / 2 })
  return () => {
    if (width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', width)
    if (height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', height)
  }
}

describe('car icons in the bays', () => {
  const drawn = () => document.querySelectorAll('svg svg[data-shape]').length
  const showCar = () => render(<BayMap slots={SLOTS} cars={[PARKED]} tasks={[]} label="Test yard map" picked={null} onPick={vi.fn()} />)

  it('are left out while the map is too small, and drawn once the Zoom in button has made them big enough', async () => {
    const restore = withBoxWidth(100) // a fitted view is wider still: under 0.7 px a unit, so under 10px tall
    try {
      showCar()
      expect(drawn()).toBe(0)
      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'Zoom in' }))
      expect(drawn()).toBe(0) // one step is not enough yet
      await user.click(screen.getByRole('button', { name: 'Zoom in' }))
      expect(drawn()).toBe(1)
    } finally {
      restore()
    }
  })

  it('are drawn once zoomed enough, only in occupied bays, hidden from screen readers, with the rego still there', () => {
    const restore = withBoxWidth(600)
    try {
      showCar()
      expect(drawn()).toBe(1)
      const bay = screen.getByRole('button', { name: /^GBA101, White ute, middle row 1, bay 1/ })
      expect(bay.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
      expect(bay.querySelector('text')!.textContent).toBe('GBA101')
      expect(bay.querySelector('svg[role="img"]')).toBeNull()
    } finally {
      restore()
    }
  })

  it('are not drawn when the map has not been measured, and the bay still shows its rego', () => {
    showCar()
    expect(drawn()).toBe(0)
    expect(screen.getByRole('button', { name: /^GBA101,/ }).querySelector('text')!.textContent).toBe('GBA101')
  })
})

/** The frame the icon and rego are drawn in is turned a quarter turn on a vertical bay: undo that to compare with the badge. */
function inFrame(bay: Element, at: { x: number; y: number }) {
  const turn = bay.children[1].getAttribute('transform')?.match(/^rotate\(-90 ([\d.]+) ([\d.]+)\)$/)
  if (!turn) return at
  const [cx, cy] = [Number(turn[1]), Number(turn[2])]
  return { x: cx - (at.y - cy), y: cy + (at.x - cx) }
}
const gap = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) =>
  Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)))

describe('the rego and icon stay clear of the status badge', () => {
  const BADGE_R = 7
  const regos = ['GBA101', 'GBA1012', 'GBA10123']
  const layoutOf = (vertical: boolean, rego: string) => {
    const slot: Slot = { ...bay('V1', 0, 0), vertical }
    const car: Car = { ...PARKED, rego, slot: 'V1' }
    render(<BayMap slots={[slot]} cars={[car]} tasks={[]} label="Test yard map" picked={null} onPick={vi.fn()} />)
    const el = screen.getByRole('button', { name: new RegExp(`^${rego},`) })
    const badge = el.children[2].querySelector('circle')!
    const text = el.querySelector('text')!
    const [tx, ty] = [Number(text.getAttribute('x')), Number(text.getAttribute('y'))]
    const half = (rego.length * 6.6) / 2 // 11px mono: 0.6em a character
    const icon = el.querySelector('svg[data-shape]')?.parentElement?.getAttribute('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/)
    return {
      badge: inFrame(el, { x: Number(badge.getAttribute('cx')), y: Number(badge.getAttribute('cy')) }),
      rego: { x: tx - half, y: ty - 5.5, w: 2 * half, h: 11 },
      icon: icon ? { x: Number(icon[1]), y: Number(icon[2]), w: 13 * (48 / 20), h: 13 } : null,
    }
  }

  for (const vertical of [false, true]) {
    for (const px of [100, 600]) {
      for (const rego of regos) {
        it(`${rego} on a ${vertical ? 'vertical' : 'flat'} bay, icon ${px === 600 ? 'shown' : 'hidden'}`, () => {
          const restore = withBoxWidth(px === 600 ? 600 : 50) // 50: too small for icons even zoomed out
          try {
            const l = layoutOf(vertical, rego)
            expect(l.icon !== null).toBe(px === 600)
            expect(gap(l.badge, l.rego)).toBeGreaterThanOrEqual(BADGE_R)
            // The icon's box corner may brush the badge's edge (the car's nose is not at the corner), no more.
            if (l.icon) expect(gap(l.badge, l.icon)).toBeGreaterThanOrEqual(BADGE_R - 1)
          } finally {
            restore()
          }
        })
      }
    }
  }
})
