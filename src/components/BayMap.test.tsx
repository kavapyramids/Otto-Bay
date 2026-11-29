// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Slot } from '../domain/types.ts'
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
