import { describe, expect, it } from 'vitest'
import { emailKey } from './password.ts'
import { CODE_LENGTH, CODE_MINUTES, codeKey, emailChangeAddrKey, emailChangeCodeEmail, emailChangeKey, emailTakenEmail, newSignInCode, oldEmailNotice, resetCodeEmail, signInCodeEmail } from './codes.ts'

describe('codeKey: each use of a code hashes in its own domain', () => {
  it('a sign-in code keeps the form it had before Phase 34, so codes sent before the release still work', () => {
    expect(codeKey('sign_in', 'rosie@yard.test', '01234567')).toBe('code:rosie@yard.test:01234567')
  })

  it('the same email and code give a different key for each use, so a reset code never signs in and back', () => {
    const keys = [codeKey('sign_in', 'r@yard.test', '01234567'), codeKey('reset', 'r@yard.test', '01234567'), emailChangeKey('r@yard.test', '01234567')]
    expect(new Set(keys).size).toBe(3)
  })

  it("an own-email change hashes the new address outside the 'email:' domain the address limits count", () => {
    expect(emailChangeAddrKey(' Rosie@Yard.Test ')).toBe('email_change_addr:rosie@yard.test')
    expect(emailChangeAddrKey('rosie@yard.test')).not.toBe(emailKey('rosie@yard.test'))
  })

  it('an own-email code is tied to the login', () => {
    expect(emailChangeKey('a', '01234567')).not.toBe(emailChangeKey('b', '01234567'))
  })
})

describe('the code emails', () => {
  const code = newSignInCode()

  it('every code is 8 numbers', () => {
    expect(code).toMatch(new RegExp(`^[0-9]{${CODE_LENGTH}}$`))
  })

  it('a code is in the body only, never the subject (lock-screen previews), with how long it lasts', () => {
    for (const email of [signInCodeEmail(code), resetCodeEmail(code), emailChangeCodeEmail(code)]) {
      expect(email.subject).not.toContain(code)
      expect(email.text).toContain(`Your code is ${code}. It lasts ${CODE_MINUTES} minutes and works once.`)
      expect(email.html).toContain(code)
      expect(email.text).toContain('Nobody from Ottobay will ask you for it.')
    }
    expect(resetCodeEmail(code).text).toContain('Your PIN stays the same.')
    expect(resetCodeEmail(code).subject).toBe('Reset your Ottobay password')
  })

  it('the taken notice and the old-address notice carry no code, no address and no link', () => {
    for (const email of [emailTakenEmail(), oldEmailNotice()]) {
      expect(email.text).not.toMatch(/[0-9]{8}|@|https?:/)
      expect(email.html).not.toMatch(/<a /)
    }
    expect(emailTakenEmail().text).toContain('nothing was changed')
  })
})
