// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Fold from './Fold.tsx'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const details = () => document.querySelector('details') as HTMLDetailsElement

/** What the browser does when a person clicks the summary. */
function toggle(open: boolean) {
  act(() => {
    details().open = open
    details().dispatchEvent(new Event('toggle'))
  })
}

describe('Fold', () => {
  it('starts closed unless defaultOpen, and shows the count and summary while closed', () => {
    render(<Fold id="done" title="Done today" count={5} summary="GBA303 by Eyad"><p>Body</p></Fold>)
    expect(details().open).toBe(false)
    expect(screen.getByText('5')).toBeTruthy()
    expect(screen.getByText('GBA303 by Eyad')).toBeTruthy()
    cleanup()
    render(<Fold id="done" title="Done today" defaultOpen><p>Body</p></Fold>)
    expect(details().open).toBe(true)
  })

  it('remembers the choice per person and section', () => {
    const { unmount } = render(<Fold id="done" person="tracy" title="Done today"><p>Body</p></Fold>)
    toggle(true)
    unmount()
    render(<Fold id="done" person="tracy" title="Done today"><p>Body</p></Fold>)
    expect(details().open).toBe(true)
    cleanup()
    render(<Fold id="done" person="rj" title="Done today"><p>Body</p></Fold>)
    expect(details().open).toBe(false)
    expect(Object.keys(JSON.parse(localStorage.getItem('gb-folds')!))).toEqual(['tracy/done'])
  })

  it('a remembered choice beats defaultOpen', () => {
    localStorage.setItem('gb-folds', JSON.stringify({ '/flagged': false }))
    render(<Fold id="flagged" title="Flagged" defaultOpen><p>Body</p></Fold>)
    expect(details().open).toBe(false)
  })

  it('forceOpen opens it, and the person can close it again', () => {
    const { rerender } = render(<Fold id="f" title="Flagged"><p>Body</p></Fold>)
    expect(details().open).toBe(false)
    rerender(<Fold id="f" title="Flagged" forceOpen><p>Body</p></Fold>)
    expect(details().open).toBe(true)
    toggle(false)
    expect(details().open).toBe(false)
  })

  it('a saved choice beats forceOpen, on first draw and when it turns on later', () => {
    localStorage.setItem('gb-folds', JSON.stringify({ '/f': false }))
    const { rerender } = render(<Fold id="f" title="Flagged" forceOpen><p>Body</p></Fold>)
    expect(details().open).toBe(false)
    rerender(<Fold id="f" title="Flagged"><p>Body</p></Fold>)
    rerender(<Fold id="f" title="Flagged" forceOpen><p>Body</p></Fold>)
    expect(details().open).toBe(false)
  })

  it('never breaks the page when storage fails', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    render(<Fold id="done" title="Done today" defaultOpen><p>Body</p></Fold>)
    expect(details().open).toBe(true)
    expect(() => toggle(false)).not.toThrow()
    expect(details().open).toBe(false)
  })
})
