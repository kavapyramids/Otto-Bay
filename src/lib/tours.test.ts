// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findTarget, hasSeenTour, placeCard, markTourSeen, replayTour, TOUR_EVENT, TOUR_TARGETS, tourAutoOff, toursFor } from './tours.ts'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('tour steps', () => {
  it.each(['groomer', 'sales', 'manager', 'gm'] as const)('%s has six steps', (role) => {
    expect(toursFor(role)).toHaveLength(6)
  })

  it('the admin has no tour', () => {
    expect(toursFor('admin')).toEqual([])
  })

  const all = (['groomer', 'sales', 'manager', 'gm'] as const).flatMap((r) => toursFor(r))

  it('every target is a known id', () => {
    for (const s of all) expect(TOUR_TARGETS).toContain(s.target)
  })

  it('words are plain: short, no dashes, no product name', () => {
    for (const s of all) {
      for (const t of [s.title, s.text]) {
        expect(t).not.toMatch(/[–—]/)
        expect(t).not.toMatch(/groomers bay/i)
      }
      expect(s.text.length).toBeLessThan(120)
      expect(s.title.length).toBeGreaterThan(0)
    }
  })

  it('the groomer Map step says gaps close up on save', () => {
    expect(toursFor('groomer').find((s) => s.target === 'tab-map')!.text).toContain('gaps close up when you save')
  })

  it('only a general manager hears about adding branch managers', () => {
    const staff = (r: 'manager' | 'gm') => toursFor(r).find((s) => s.target === 'tab-staff')!.text
    expect(staff('gm')).toContain('branch managers')
    expect(staff('manager')).not.toContain('branch managers')
  })
})

describe('seen', () => {
  it('is false until marked, then true for that person only', () => {
    expect(hasSeenTour('a')).toBe(false)
    markTourSeen('a')
    expect(hasSeenTour('a')).toBe(true)
    expect(hasSeenTour('b')).toBe(false)
    expect(JSON.parse(localStorage.getItem('gb-tours')!)).toEqual({ a: true })
  })

  it('survives corrupt storage', () => {
    localStorage.setItem('gb-tours', '{nope')
    expect(hasSeenTour('a')).toBe(false)
    localStorage.setItem('gb-tours', '[1]')
    expect(hasSeenTour('a')).toBe(false)
  })

  it('does not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(hasSeenTour('z')).toBe(false)
    expect(() => markTourSeen('z')).not.toThrow()
    expect(tourAutoOff()).toBe(false)
    // Without storage the mark is still kept for the session, so the tour doesn't reopen on every page load.
    expect(hasSeenTour('z')).toBe(true)
  })
})

describe('placeCard', () => {
  const view = { width: 375, height: 812 }
  const card = { width: 340, height: 180 }
  it('goes above a target in the lower half and below one in the upper half', () => {
    const low = placeCard({ top: 700, left: 10, width: 80, height: 40 }, card, view, 760)
    expect(low.top + card.height).toBeLessThanOrEqual(700)
    const high = placeCard({ top: 20, left: 10, width: 80, height: 40 }, card, view, 760)
    expect(high.top).toBeGreaterThanOrEqual(60)
  })

  it('stays inside the screen and above the tab bar, whatever the target', () => {
    for (const t of [{ top: 0, left: 0, width: 375, height: 812 }, { top: 790, left: 340, width: 30, height: 20 }, { top: 5, left: 360, width: 15, height: 15 }]) {
      const p = placeCard(t, card, view, 740)
      expect(p.top).toBeGreaterThanOrEqual(8)
      expect(p.top + card.height).toBeLessThanOrEqual(740 - 8)
      expect(p.left).toBeGreaterThanOrEqual(8)
      expect(p.left + card.width).toBeLessThanOrEqual(375 - 8)
    }
  })
})

describe('findTarget', () => {
  it('skips a hidden twin and finds the visible one', () => {
    document.body.innerHTML = '<button data-tour="search" id="a"></button><button data-tour="search" id="b"></button>'
    const [a] = document.querySelectorAll<HTMLElement>('#a')
    a.checkVisibility = () => false
    expect(findTarget('search')?.id).toBe('b')
    expect(findTarget('board')).toBeNull()
  })
})

describe('switches', () => {
  it('gb-tour-off turns auto-start off', () => {
    expect(tourAutoOff()).toBe(false)
    localStorage.setItem('gb-tour-off', '1')
    expect(tourAutoOff()).toBe(true)
  })

  it('replayTour tells the page to start the tour', () => {
    const heard = vi.fn()
    window.addEventListener(TOUR_EVENT, heard)
    replayTour()
    window.removeEventListener(TOUR_EVENT, heard)
    expect(heard).toHaveBeenCalledOnce()
  })
})
