import { afterEach, describe, expect, it, vi } from 'vitest'
import { CODE_LENGTH, CODE_MINUTES, CODE_WRONG, newSignInCode, readForgot, signInCodeEmail } from './logic.ts'

describe('readForgot: what is gone', () => {
  it('the old Forgot PIN link and setup code actions (Phase 34), and anything else, are nonsense', () => {
    expect(readForgot(null)).toBe("That request didn't make sense.")
    for (const action of ['request', 'reset', 'setup', 'reset_pin'])
      expect(readForgot({ action, email: 'rosie@yard.test', token: 'x'.repeat(43), code: 'K7QM-3XWP', newPin: '48213906' }), action).toBe("That request didn't make sense.")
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
