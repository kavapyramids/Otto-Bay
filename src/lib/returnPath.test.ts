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
    for (const bad of ['/reset-pin', '/reset-pin/', '/reset-pin#abc', '/reset-pin?x=1', '/setup', '/setup#a', '/']) expect(safeReturnPath(bad), bad).toBeNull()
  })

  it('cannot reach the Forgot PIN page by case or percent-encoding', () => {
    for (const bad of ['/Reset-Pin', '/Reset-Pin#tok', '/RESET-PIN#x', '/%72eset-pin', '/%72eset-pin#tok', '/reset-pin%2F', '/reset%2Dpin', '/reset-pin//']) {
      expect(safeReturnPath(bad), bad).toBeNull()
    }
  })

  it('refuses a malformed percent-encoding', () => {
    for (const bad of ['/%E0%A4%A', '/%', '/yards?x=%zz#%']) expect(safeReturnPath(bad), bad).toBeNull()
  })

  it('keeps encoded slashes and backslashes: they stay inside the path, on this site', () => {
    for (const ok of ['/%2F%2Fevil', '/%5Cevil']) expect(safeReturnPath(ok), ok).toBe(ok)
  })

  it('refuses whitespace and control characters, raw or encoded, in the path, query or hash', () => {
    const bad = ['/\t/evil', '/\r/evil', '/%09/evil', '/%0d/evil', '/%0A/evil', '/yards#a\tb', '/yards#a b', '/yards?x=\nhttps://evil', '/yards#%09', '/\u0000x']
    for (const b of bad) expect(safeReturnPath(b), JSON.stringify(b)).toBeNull()
  })

  it('refuses dot segments, which a browser folds into another path', () => {
    for (const bad of ['/.//evil', '/./office', '/../office', '/yards/..//evil', '/%2e%2e/office']) expect(safeReturnPath(bad), bad).toBeNull()
  })
})
