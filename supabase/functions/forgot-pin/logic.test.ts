import { afterEach, describe, expect, it, vi } from 'vitest'
import { NEW_PIN_SHAPE, PIN_TAKEN, TOO_MANY_TRIES, WEAK_PIN } from '../_shared/guard.ts'
import { CODE_LENGTH, CODE_MINUTES, CODE_WRONG, LINK_DONE, newResetToken, newSignInCode, readForgot, resetRefusal, SETUP_WRONG, setupRefusal, signInCodeEmail, tokenHash } from './logic.ts'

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
    expect(readForgot({ action: 'reset', token, newPin: '48213906', captchaToken: 'tok' })).toEqual({ action: 'reset', token, newPin: '48213906', captchaToken: 'tok' })
    expect(readForgot({ action: 'reset', token, newPin: '48213906' })).toEqual({ action: 'reset', token, newPin: '48213906', captchaToken: null })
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

describe('readForgot: the two sign-in code actions', () => {
  it('send_code: the work email trimmed and lower-case (null when it cannot be anyone\'s), and the robot-check token', () => {
    expect(readForgot({ action: 'send_code', email: ' Rosie@Example.CO.NZ ', captchaToken: 'tok' })).toEqual({
      action: 'send_code',
      email: 'rosie@example.co.nz',
      captchaToken: 'tok',
    })
    expect(readForgot({ action: 'send_code', email: 'rosie' })).toEqual({ action: 'send_code', email: null, captchaToken: null })
  })

  it('code_sign_in: the work email, the code as typed (leading zeros kept) and the robot-check token', () => {
    expect(readForgot({ action: 'code_sign_in', email: ' Rosie@Example.CO.NZ ', code: '00123456', captchaToken: 'tok' })).toEqual({
      action: 'code_sign_in',
      email: 'rosie@example.co.nz',
      code: '00123456',
      captchaToken: 'tok',
    })
    expect(readForgot({ action: 'code_sign_in', email: 'rosie@example.co.nz', code: '12345678' })).toEqual({
      action: 'code_sign_in',
      email: 'rosie@example.co.nz',
      code: '12345678',
      captchaToken: null,
    })
  })

  it('code_sign_in: a wrong-shaped code or email gets the one wrong-code reply', () => {
    for (const bad of ['1234567', '123456789', '1234567a', ' 12345678', '', 12345678, undefined])
      expect(readForgot({ action: 'code_sign_in', email: 'rosie@example.co.nz', code: bad }), String(bad)).toBe(CODE_WRONG)
    for (const bad of ['rosie', '', 42, undefined])
      expect(readForgot({ action: 'code_sign_in', email: bad, code: '12345678' }), String(bad)).toBe(CODE_WRONG)
  })

  it('the words and length the app shows', () => {
    expect(CODE_WRONG).toBe("That code didn't work. Check it, or ask for a new one.")
    expect(CODE_LENGTH).toBe(8)
    // public.sign_in_code_request stores codes for 10 minutes: change both together.
    expect(CODE_MINUTES).toBe(10)
  })
})

describe('sign-in codes', () => {
  afterEach(() => vi.restoreAllMocks())

  /** Makes crypto.getRandomValues hand out these numbers, one per call. */
  const draws = (...values: number[]) =>
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      ;(array as unknown as Uint32Array)[0] = values.shift()!
      return array
    })

  it('are 8 numbers, different each time', () => {
    expect(newSignInCode()).toMatch(/^[0-9]{8}$/)
    expect(new Set(Array.from({ length: 20 }, newSignInCode)).size).toBeGreaterThan(1)
  })

  it('keep leading zeros', () => {
    draws(4_100_000_042)
    expect(newSignInCode()).toBe('00000042')
  })

  it('throw away a draw of 4,200,000,000 or more (no modulo bias) and draw again', () => {
    const spy = draws(4_200_000_000, 4_294_967_295, 4_199_999_999)
    expect(newSignInCode()).toBe('99999999')
    expect(spy).toHaveBeenCalledTimes(3)
  })
})

describe('signInCodeEmail', () => {
  const email = signInCodeEmail('01234567')

  it('has the code in the body only, never in the subject', () => {
    expect(email.subject).toBe('Your Ottobay sign-in code')
    expect(email.subject).not.toContain('01234567')
    expect(email.text).toContain('Your code is 01234567. It lasts 10 minutes and works once.')
    expect(email.html).toContain('Your code is 01234567. It lasts 10 minutes and works once.')
  })

  it('warns, with no link, em dash or exclamation mark', () => {
    for (const part of [email.text, email.html]) {
      expect(part).toContain('Nobody from Ottobay will ask you for it.')
      expect(part).toContain("If you didn't ask for this, ignore this email and tell Tracy or RJ.")
      expect(part).not.toMatch(/http|href|—|!/)
    }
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

describe('readForgot: a setup code (Phase 24)', () => {
  it('reads the code as its 8 symbols, the new PIN and the robot-check token', () => {
    expect(readForgot({ action: 'setup', code: ' k7qm-3xwp ', newPin: '48213906', captchaToken: 'tok' })).toEqual({
      action: 'setup',
      code: 'K7QM3XWP',
      newPin: '48213906',
      captchaToken: 'tok',
    })
    expect(readForgot({ action: 'setup', code: 'K7QM 3XWP', newPin: '48213906' })).toMatchObject({ code: 'K7QM3XWP', captchaToken: null })
  })

  it('a code that cannot be one gets the one wrong-code reply', () => {
    for (const bad of ['', 'K7QM-3XW', 'K7QM-3XWPP', 'K7QM-3XW0', 'K7QM-3XWI', 42, null, undefined]) {
      expect(readForgot({ action: 'setup', code: bad, newPin: '48213906' }), String(bad)).toBe(SETUP_WRONG)
    }
  })

  it('the new PIN is 8 numbers and not weak', () => {
    for (const bad of ['1234567', '123456789', '4821390a', 48213906]) expect(readForgot({ action: 'setup', code: 'K7QM-3XWP', newPin: bad })).toBe(NEW_PIN_SHAPE)
    for (const weak of ['12345678', '25121999', '77777777']) expect(readForgot({ action: 'setup', code: 'K7QM-3XWP', newPin: weak })).toBe(WEAK_PIN)
  })

  it('a reset link refuses a weak PIN too', () => {
    expect(readForgot({ action: 'reset', token, newPin: '19991225' })).toBe(WEAK_PIN)
  })
})

describe('setupRefusal: words for each refused setup code', () => {
  it('wrong, expired, used, replaced and used-up codes are one reply, which never says whether a login exists', () => {
    expect(SETUP_WRONG).toBe("That code didn't work. Check it, or ask Tracy or RJ for a new one.")
    for (const outcome of ['expired', 'used_up', 'something new']) expect(setupRefusal(outcome)).toBe(SETUP_WRONG)
  })

  it('a taken PIN and too many tries have their own words', () => {
    expect(setupRefusal('taken')).toBe(PIN_TAKEN)
    expect(setupRefusal('too_many')).toBe(TOO_MANY_TRIES)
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

describe('readForgot: Forgot password (Phase 34)', () => {
  it('send_reset_code: as send_code, the work email clean (null when it cannot be anyone\'s)', () => {
    expect(readForgot({ action: 'send_reset_code', email: ' Rosie@Yard.Test ', captchaToken: 'tok' })).toEqual({ action: 'send_reset_code', email: 'rosie@yard.test', captchaToken: 'tok' })
    expect(readForgot({ action: 'send_reset_code', email: 'rosie' })).toEqual({ action: 'send_reset_code', email: null, captchaToken: null })
  })

  it('reset_password: the email, the code and the new password exactly as typed (its rules are checked in index.ts)', () => {
    expect(readForgot({ action: 'reset_password', email: 'Rosie@yard.test', code: '01234567', newPassword: ' harbour lights 7', captchaToken: 't' })).toEqual({
      action: 'reset_password',
      email: 'rosie@yard.test',
      code: '01234567',
      newPassword: ' harbour lights 7',
      captchaToken: 't',
    })
  })

  it('reset_password: a wrong-shaped code or email gets the one code reply; a missing password makes no sense', () => {
    for (const bad of ['1234567', '123456789', 'abcdefgh', 12345678]) expect(readForgot({ action: 'reset_password', email: 'r@yard.test', code: bad, newPassword: 'x' })).toBe(CODE_WRONG)
    expect(readForgot({ action: 'reset_password', email: 'r', code: '01234567', newPassword: 'x' })).toBe(CODE_WRONG)
    expect(readForgot({ action: 'reset_password', email: 'r@yard.test', code: '01234567' })).toBe("That request didn't make sense.")
  })
})
