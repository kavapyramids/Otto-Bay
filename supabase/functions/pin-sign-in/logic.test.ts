import { describe, expect, it } from 'vitest'
import { PIN_ONLY_CLOSED, readSignIn, refusalFor, TOO_MANY, WRONG } from './logic.ts'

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
