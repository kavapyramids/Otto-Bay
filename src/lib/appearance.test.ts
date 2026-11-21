// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { applyAppearance, readAppearance, saveAppearance } from './appearance.ts'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('appearance', () => {
  it('follows the device until a choice is saved', () => {
    expect(readAppearance()).toBe('system')
  })

  it('saves Dark and Light, and sets the attribute', () => {
    saveAppearance('dark')
    expect(readAppearance()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    saveAppearance('light')
    expect(readAppearance()).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('Match my device clears the saved choice and the attribute', () => {
    saveAppearance('dark')
    saveAppearance('system')
    expect(readAppearance()).toBe('system')
    expect(localStorage.getItem('gb-appearance')).toBeNull()
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })

  it('ignores a junk saved value', () => {
    localStorage.setItem('gb-appearance', 'purple')
    expect(readAppearance()).toBe('system')
    applyAppearance('system')
    expect(document.documentElement.dataset.theme).toBeUndefined()
  })
})
