import { describe, expect, it } from 'vitest'
import { safeReturnPath } from './returnPath.ts'

describe('safeReturnPath', () => {
  it('keeps a same-app path with its query and hash', () => {
    expect(safeReturnPath('/yards?car=GBA202')).toBe('/yards?car=GBA202')
    expect(safeReturnPath('/profile/feedback#my-feedback')).toBe('/profile/feedback#my-feedback')
    expect(safeReturnPath('/office')).toBe('/office')
  })

  it('refuses anything that is not a single-slash path', () => {
    for (const bad of ['//evil.example', '/\\evil.example', '\\\\evil', 'https://evil.example', 'javascript:alert(1)', 'yards', '', '/\nhttps://evil', '/ /x']) {
      expect(safeReturnPath(bad), bad).toBeNull()
    }
  })

  it('refuses non-strings', () => {
    for (const bad of [undefined, null, 5, {}, ['/office']]) expect(safeReturnPath(bad)).toBeNull()
  })

  it('never returns to the Forgot PIN page, or to the start itself', () => {
    for (const bad of ['/reset-pin', '/reset-pin/', '/reset-pin#abc', '/reset-pin?x=1', '/']) expect(safeReturnPath(bad), bad).toBeNull()
  })
})
