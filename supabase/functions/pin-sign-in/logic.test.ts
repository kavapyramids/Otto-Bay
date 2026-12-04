import { describe, expect, it } from 'vitest'
import { NEW_PIN_SHAPE, PIN_TAKEN, WEAK_PIN } from '../_shared/guard.ts'
import { PASSWORD_WORDS } from '../_shared/password.ts'
import { passwordRefusal, PIN_NOT_SAVED, PIN_ONLY_CLOSED, readPasswordRequest, readSignIn, refusalFor, TEMP_USED_UP, TOO_MANY, WRONG } from './logic.ts'

describe('readSignIn', () => {
  it('PIN only when no email is given', () => {
    expect(readSignIn({ pin: '12345678' })).toEqual({ pin: '12345678', email: null })
    expect(readSignIn({ pin: '87654321', email: null })).toEqual({ pin: '87654321', email: null })
  })

  it('trims and lower-cases the work email, as staff_emails stores it', () => {
    expect(readSignIn({ pin: '12345678', email: '  Rosie@Example.CO.NZ ' })).toEqual({ pin: '12345678', email: 'rosie@example.co.nz' })
  })

  it('a 6-number PIN no longer signs in, with or without an email (not counted as a try)', () => {
    expect(readSignIn({ pin: '123456' })).toBe('wrong')
    expect(readSignIn({ pin: '123456', email: 'a@b.nz' })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: 'a@b.nz' })).toEqual({ pin: '12345678', email: 'a@b.nz' })
  })

  it('a PIN or email that cannot be anyone\'s gets the same answer as a wrong PIN', () => {
    expect(readSignIn(null)).toBe('wrong')
    expect(readSignIn({})).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: '' })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: 'rosie' })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: 42 })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: `${'x'.repeat(250)}@b.nz` })).toBe('wrong')
  })
})

describe('refusalFor', () => {
  it('every failure the database reports as wrong (unknown email, no email, turned off, wrong PIN) is one reply', () => {
    // The database gives these all the same outcome; this is the one reply for it, the same as a malformed request.
    expect(refusalFor('wrong')).toEqual({ status: 400, code: 'invalid_credentials' })
    expect(WRONG).toBe(refusalFor('wrong'))
  })

  it('a PIN two logins share gets exactly the wrong-PIN reply, so a guesser learns nothing', () => {
    expect(refusalFor('shared')).toEqual(refusalFor('wrong'))
  })

  it('only the hard limits and the PIN-only switch have replies of their own', () => {
    expect(refusalFor('too_many')).toEqual({ status: 429, code: 'over_request_rate_limit' })
    expect(TOO_MANY).not.toEqual(WRONG)
  })

  it('when PIN-only sign-in is closed, the reply has its own code (the screen switches to work email and PIN)', () => {
    expect(refusalFor('pin_only_closed')).toEqual({ status: 403, code: 'pin_only_closed' })
    expect(PIN_ONLY_CLOSED).not.toEqual(WRONG)
    // Not a 429: the app reads 429 as "too many tries", which would hide the way round.
    expect(PIN_ONLY_CLOSED.status).not.toBe(429)
  })
})

describe('readPasswordRequest (Phase 27: work email and password)', () => {
  it('is not a password request when there is no password: the PIN shapes go on as before', () => {
    expect(readPasswordRequest({ pin: '12345678' })).toBeNull()
    expect(readPasswordRequest({ pin: '12345678', email: 'a@b.nz' })).toBeNull()
    expect(readPasswordRequest(null)).toBeNull()
  })

  it('reads a sign-in: the email trimmed and lower-case, the password exactly as typed', () => {
    expect(readPasswordRequest({ email: ' Rosie@Example.com ', password: ' harbour lights ' })).toEqual({
      kind: 'password',
      email: 'rosie@example.com',
      password: ' harbour lights ',
    })
  })

  it('a sign-in that can be nobody\'s gets the plain wrong reply (and is never counted)', () => {
    for (const body of [
      { email: 'rosie', password: 'harbour lights' },
      { email: '', password: 'harbour lights' },
      { password: 'harbour lights' },
      { email: 'rosie@example.com', password: '' },
      { email: 'rosie@example.com', password: 42 },
      { email: 'rosie@example.com', password: 'x'.repeat(65) },
    ])
      expect(readPasswordRequest(body)).toBe(WRONG)
  })

  it('reads the first-time step: new password and an optional PIN', () => {
    const base = { email: 'nell@example.com', password: 'feijoa0427', newPassword: 'harbour lights 7' }
    expect(readPasswordRequest({ ...base, newPin: '48213906' })).toEqual({ kind: 'first_time', ...base, newPin: '48213906' })
    for (const skipped of [undefined, null, '']) expect(readPasswordRequest({ ...base, newPin: skipped })).toEqual({ kind: 'first_time', ...base, newPin: null })
  })

  it('refuses a new password that breaks the rules, with words (the first-time one included)', () => {
    const base = { email: 'nell.w@example.com', password: 'feijoa0427' }
    expect(readPasswordRequest({ ...base, newPassword: 'short' })).toEqual({ status: 400, code: 'weak_password', message: PASSWORD_WORDS.short })
    expect(readPasswordRequest({ ...base, newPassword: 'feijoa0427' })).toEqual({ status: 400, code: 'weak_password', message: PASSWORD_WORDS.temp })
    expect(readPasswordRequest({ email: 'nell.woodward@example.com', password: 'secret!!', newPassword: 'NELL.WOODWARD' })).toEqual({ status: 400, code: 'weak_password', message: PASSWORD_WORDS.email })
    expect(readPasswordRequest({ email: 'nell@example.com', password: 'my old one!', newPassword: 'my old one!' })).toEqual({ status: 400, code: 'weak_password', message: PASSWORD_WORDS.same })
    expect(readPasswordRequest({ ...base, newPassword: 42 })).toEqual({ status: 400, code: 'weak_password', message: PASSWORD_WORDS.short })
  })

  it('refuses a chosen PIN that is not 8 numbers or is easy to guess, with words', () => {
    const base = { email: 'nell@example.com', password: 'feijoa0427', newPassword: 'harbour lights 7' }
    expect(readPasswordRequest({ ...base, newPin: '1234' })).toEqual({ status: 400, code: 'weak_pin', message: NEW_PIN_SHAPE })
    expect(readPasswordRequest({ ...base, newPin: 12345678 })).toEqual({ status: 400, code: 'weak_pin', message: NEW_PIN_SHAPE })
    expect(readPasswordRequest({ ...base, newPin: '12345678' })).toEqual({ status: 400, code: 'weak_pin', message: WEAK_PIN })
  })

  it('a first-time step with an email or first-time password that can be nobody\'s is plainly wrong', () => {
    expect(readPasswordRequest({ email: 'nell', password: 'feijoa0427', newPassword: 'harbour lights 7' })).toBe(WRONG)
    expect(readPasswordRequest({ email: 'nell@example.com', password: '', newPassword: 'harbour lights 7' })).toBe(WRONG)
  })
})

describe('the password replies', () => {
  it('sign-in: anything but ok and first_time is the one wrong reply, or too many tries', () => {
    expect(passwordRefusal('wrong')).toBe(WRONG)
    expect(passwordRefusal('too_many')).toBe(TOO_MANY)
  })

  it('first-time step: a taken PIN and a used-up first-time password have words (only someone with the right one sees them)', () => {
    expect(passwordRefusal('taken')).toEqual({ status: 400, code: 'pin_taken', message: PIN_TAKEN })
    expect(passwordRefusal('used_up')).toEqual({ status: 400, code: 'temp_used_up', message: TEMP_USED_UP })
    expect(TEMP_USED_UP).toMatch(/new first-time password/)
  })

  it('when the PIN fails after the password is saved, the words say the password is set', () => {
    expect(PIN_NOT_SAVED).toEqual({ status: 500, code: 'pin_not_saved', message: expect.stringMatching(/password is set/) })
  })
})
