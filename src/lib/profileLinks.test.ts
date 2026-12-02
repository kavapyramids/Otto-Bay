import { describe, expect, it } from 'vitest'
import { legacyProfilePath } from './profileLinks.ts'

describe('legacyProfilePath', () => {
  it('sends the old Profile section links to the page that now holds them', () => {
    expect(legacyProfilePath('#my-feedback')).toBe('/profile/feedback#my-feedback')
    for (const id of ['alerts', 'appearance', 'tour']) expect(legacyProfilePath(`#${id}`)).toBe(`/profile/settings#${id}`)
  })

  it('leaves Change PIN, no hash and unknown hashes on Profile itself', () => {
    for (const hash of ['#change-pin', '', '#', '#nope', '#constructor', '#__proto__', '#toString', '#hasOwnProperty']) expect(legacyProfilePath(hash), hash).toBeNull()
  })
})
