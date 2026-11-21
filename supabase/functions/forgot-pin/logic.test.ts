import { describe, expect, it } from 'vitest'
import { NEW_PIN_SHAPE } from '../_shared/guard.ts'
import { LINK_DONE, newResetToken, readForgot, resetRefusal, tokenHash } from './logic.ts'

const token = newResetToken()

describe('readForgot: the two actions', () => {
  it('request: the work email trimmed and lower-case, and the robot-check token', () => {
    expect(readForgot({ action: 'request', email: ' Rosie@Example.CO.NZ ', captchaToken: 'tok' })).toEqual({
      action: 'request',
      email: 'rosie@example.co.nz',
      captchaToken: 'tok',
    })
  })

  it('request: an email that cannot be anyone\'s is null (the same reply as an unknown one), a missing token is null', () => {
    expect(readForgot({ action: 'request', email: 'rosie' })).toEqual({ action: 'request', email: null, captchaToken: null })
    expect(readForgot({ action: 'request', email: 42, captchaToken: '' })).toEqual({ action: 'request', email: null, captchaToken: null })
  })

  it('reset: the link token, an 8-number PIN and the robot-check token (null when missing, so the check refuses it)', () => {
    expect(readForgot({ action: 'reset', token, newPin: '12345678', captchaToken: 'tok' })).toEqual({ action: 'reset', token, newPin: '12345678', captchaToken: 'tok' })
    expect(readForgot({ action: 'reset', token, newPin: '12345678' })).toEqual({ action: 'reset', token, newPin: '12345678', captchaToken: null })
  })

  it('reset: a token that was never made here gets the expired-link words; a wrong-shaped PIN gets the PIN words', () => {
    for (const bad of ['', 'short', `${token}x`, token.replace(/.$/, '='), 42, undefined])
      expect(readForgot({ action: 'reset', token: bad, newPin: '12345678' }), String(bad)).toBe(LINK_DONE)
    for (const bad of ['1234567', '123456789', '1234567a', 12345678]) expect(readForgot({ action: 'reset', token, newPin: bad })).toBe(NEW_PIN_SHAPE)
  })

  it('anything else is nonsense', () => {
    expect(readForgot(null)).toBe("That request didn't make sense.")
    expect(readForgot({ action: 'reset_pin' })).toBe("That request didn't make sense.")
  })
})

describe('reset tokens', () => {
  it('are 32 random bytes, base64url without padding (43 characters), different each time', () => {
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newResetToken()).not.toBe(token)
  })

  it('are stored only as their SHA-256, which does not contain the token', async () => {
    const hash = await tokenHash(token)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(await tokenHash(token)).toBe(hash)
    expect(await tokenHash(newResetToken())).not.toBe(hash)
    expect(hash).not.toContain(token)
    // A known answer: SHA-256 of "abc".
    expect(await tokenHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('resetRefusal: words for each refused reset', () => {
  it('an expired, used or unknown link is one reply; a taken PIN and too many tries have their own', () => {
    expect(resetRefusal('expired')).toBe('That link has expired or been used. Ask for a new one.')
    expect(resetRefusal('taken')).toBe('Choose a different PIN.')
    expect(resetRefusal('too_many')).toBe('Too many tries. Wait 15 minutes, then try again.')
    expect(resetRefusal('something new')).toBe(LINK_DONE)
  })

  it("the link's 3rd taken PIN uses the link up: they're told to ask for a new one", () => {
    expect(resetRefusal('used_up')).toBe('That PIN is taken too. Ask for a new link, then choose a different PIN.')
    expect(resetRefusal('used_up')).not.toBe(resetRefusal('taken'))
  })
})
