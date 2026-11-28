// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { followDevice, readAppearance, saveAppearance } from './appearance.ts'

/** A fake device: `device.dark` is what the device prefers, and `device.switchTo` fires the change event. */
const device = { dark: false, listeners: [] as (() => void)[], switchTo(dark: boolean) { this.dark = dark; this.listeners.forEach((l) => l()) } }
const theme = () => document.documentElement.dataset.theme
const bar = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')

beforeEach(() => {
  localStorage.clear()
  device.dark = false
  device.listeners = []
  document.head.innerHTML = '<meta name="theme-color" content="#000000">'
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return device.dark },
    addEventListener: (_: string, l: () => void) => device.listeners.push(l),
  }))
})

describe('appearance', () => {
  it('follows the device until a choice is saved', () => {
    expect(readAppearance()).toBe('system')
  })

  it('Match my device resolves from the device, and clears the saved choice', () => {
    device.dark = true
    saveAppearance('system')
    expect(theme()).toBe('dark')
    expect(localStorage.getItem('gb-appearance')).toBeNull()
    expect(readAppearance()).toBe('system')
  })

  it('an explicit choice beats the device, is saved, and sets the bar colour', () => {
    device.dark = true
    saveAppearance('light')
    expect(theme()).toBe('light')
    expect(readAppearance()).toBe('light')
    expect(bar()).toBe('#ffffff')
    saveAppearance('dark')
    expect(theme()).toBe('dark')
    expect(bar()).toBe('#111d24')
  })

  it('ignores a junk saved value', () => {
    localStorage.setItem('gb-appearance', 'purple')
    expect(readAppearance()).toBe('system')
  })

  it('follows the device switching only while the choice is Match my device', () => {
    followDevice()
    saveAppearance('system')
    device.switchTo(true)
    expect(theme()).toBe('dark')
    saveAppearance('light')
    device.switchTo(false)
    device.switchTo(true)
    expect(theme()).toBe('light')
  })
})
