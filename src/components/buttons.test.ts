import { describe, expect, it } from 'vitest'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL, BTN_ICON, BTN_ICON_DANGER, BTN_MAIN, BTN_QUIET, BTN_QUIET_DANGER, SEGMENT, TAB, segment, tab } from './buttons.ts'

const classes = (s: string) => s.split(/\s+/)

describe('the button kinds', () => {
  const kinds = { BTN_MAIN, BTN, BTN_QUIET, BTN_QUIET_DANGER, BTN_DANGER, BTN_DANGER_FINAL, BTN_ICON, BTN_ICON_DANGER, SEGMENT, TAB }

  it.each(Object.entries(kinds))('%s is at least 44px tall and dims when turned off', (_, kind) => {
    expect(classes(kind).some((c) => c === 'min-h-11' || c === 'size-11')).toBe(true)
    expect(classes(kind)).toContain('disabled:opacity-45')
    expect(classes(kind)).toContain('disabled:cursor-not-allowed')
  })

  it('boxed kinds have 4px corners', () => {
    for (const kind of [BTN_MAIN, BTN, BTN_DANGER, BTN_DANGER_FINAL, BTN_ICON, BTN_ICON_DANGER, segment(true, true)]) expect(classes(kind)).toContain('rounded-sm')
  })

  it('danger is a red outline and the final confirm is a red fill', () => {
    expect(classes(BTN_DANGER)).toEqual(expect.arrayContaining(['border-alert', 'text-alert', 'bg-surface']))
    expect(classes(BTN_DANGER_FINAL)).toEqual(expect.arrayContaining(['bg-alert', 'text-on-alert']))
    expect(classes(BTN_QUIET_DANGER)).toContain('text-alert')
    expect(classes(BTN_ICON_DANGER)).toEqual(expect.arrayContaining(['border-alert', 'text-alert', 'size-11']))
  })

  it('the icon button is a 44px square', () => {
    expect(classes(BTN_ICON)).toContain('size-11')
  })

  it('a picked part and the current tab are teal, never near-black', () => {
    expect(classes(segment(true))).toEqual(expect.arrayContaining(['bg-brand-tint', 'text-brand-text', 'ring-brand']))
    expect(classes(segment(false))).not.toContain('bg-brand-tint')
    // A boxed part has its own 1px border, so 1px of ring makes the same 2px teal line.
    expect(classes(segment(true, true))).toEqual(expect.arrayContaining(['border-brand', 'ring-1']))
    expect(classes(segment(true))).toContain('ring-2')
    expect(classes(tab(true))).toContain('border-brand')
    expect(classes(tab(false))).toContain('border-transparent')
    for (const s of [segment(true), tab(true)]) expect(s).not.toMatch(/bg-ink|text-surface/)
  })
})
