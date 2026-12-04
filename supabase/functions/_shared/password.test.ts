import { describe, expect, it } from 'vitest'
import { DEMO_PASSWORD } from '../../../src/data/seed.ts'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { COMMON_PASSWORDS, isCommonPassword, serverPasswordProblem } from './common-passwords.ts'
import { pinPassword, readWorkEmail } from './guard.ts'
import {
  emailKey,
  isTempShaped,
  newTempPassword,
  PASSWORD_MAX,
  PASSWORD_MIN,
  passwordProblem,
  passwordSecret,
  RANDOM_LIMIT,
  readPassword,
  TEMP_DIGITS,
  TEMP_FRUIT,
} from './password.ts'

const email = 'rosie.k@example.com'

describe('passwordProblem (the rules for a password of their own)', () => {
  it('takes a sensible password', () => {
    for (const ok of ['harbour lights 7', 'Tui-sings-at-dawn', 'correct horse', 'x'.repeat(PASSWORD_MAX)]) expect(passwordProblem(ok, { email })).toBeNull()
  })

  it('needs 8 to 64 characters, counted as characters, not bytes', () => {
    expect(PASSWORD_MIN).toBe(8)
    expect(PASSWORD_MAX).toBe(64)
    expect(passwordProblem('short1!', { email })).toBe('A password needs at least 8 characters.')
    expect(passwordProblem('tui-8-ok', { email })).toBeNull()
    expect(passwordProblem('x'.repeat(65), { email })).toBe('A password can have at most 64 characters.')
    expect(passwordProblem('ā'.repeat(64), { email })).toBeNull()
    // A decomposed accent is normalised first, so it counts once.
    expect(passwordProblem('ā'.repeat(64), { email })).toBeNull()
  })

  it('is never only numbers, so it can never be taken for a PIN', () => {
    expect(passwordProblem('5820391758', { email })).toBe("A password can't be only numbers.")
    expect(passwordProblem('5820391758203917', { email })).toBe("A password can't be only numbers.")
  })

  it('leaves the common-password list to the server (the app never loads it)', () => {
    expect(passwordProblem('sunshine', { email })).toBeNull()
    expect(serverPasswordProblem('sunshine', { email })).toBe('That password is too common. Choose another.')
  })

  it('refuses anything shaped like a temporary password (a fruit and numbers)', () => {
    expect(passwordProblem('feijoa4821', { email })).toBe("Choose a password that isn't a fruit and numbers.")
    expect(passwordProblem('Mango12345678', { email })).toBe("Choose a password that isn't a fruit and numbers.")
    expect(passwordProblem('feijoa trees 4821', { email })).toBeNull()
  })

  it('refuses the part of the work email before the @, and the whole email', () => {
    expect(passwordProblem('Rosie.K', { email: 'rosie.k@example.com' })).toBe('A password needs at least 8 characters.')
    expect(passwordProblem('rosie.kaye', { email: 'Rosie.Kaye@Example.com' })).toBe("Don't use your work email as your password.")
    expect(passwordProblem('rosie.kaye@example.com', { email: 'rosie.kaye@example.com' })).toBe("Don't use your work email as your password.")
    expect(passwordProblem('rosie.kaye', { email: null })).toBeNull()
  })

  it('refuses the temporary password itself', () => {
    expect(passwordProblem('the old one!', { email, temporary: 'the old one!' })).toBe('Choose a new password, not your first-time password.')
    expect(passwordProblem('the new one!', { email, temporary: 'the old one!' })).toBeNull()
  })

  it('refuses something that is not text', () => {
    expect(passwordProblem(undefined, { email })).toBe('A password needs at least 8 characters.')
    expect(passwordProblem(42, { email })).toBe('A password needs at least 8 characters.')
  })
})

describe('serverPasswordProblem and the common-password list (common-passwords.ts)', () => {
  it('refuses common passwords from the SecLists list and the starter list, whatever the case', () => {
    for (const common of ['Sunshine', 'FOOTBALL', 'trustno1', 'Password123', 'QWERTYUIOP', 'iloveyou123', 'ottobay123', 'Demo-Password'])
      expect(serverPasswordProblem(common, { email })).toBe('That password is too common. Choose another.')
    expect(serverPasswordProblem(DEMO_PASSWORD, { email })).toBe('That password is too common. Choose another.')
  })

  it('takes an uncommon password of 8 characters, and still runs every other rule first', () => {
    expect(serverPasswordProblem('tui-8-ok', { email })).toBeNull()
    expect(serverPasswordProblem('short1!', { email })).toBe('A password needs at least 8 characters.')
    expect(serverPasswordProblem('12345678', { email })).toBe("A password can't be only numbers.")
    expect(serverPasswordProblem(undefined, { email })).toBe('A password needs at least 8 characters.')
    expect(isCommonPassword('harbour lights 7')).toBe(false)
  })

  it('holds only plain lower-case printable ASCII strings of PASSWORD_MIN or more characters, each once', () => {
    expect(COMMON_PASSWORDS.length).toBeGreaterThan(2000)
    for (const common of COMMON_PASSWORDS) {
      expect(typeof common).toBe('string')
      expect(common).toMatch(/^[!-~]+$/)
      expect(common).toBe(common.toLowerCase())
      expect(common.length).toBeGreaterThanOrEqual(PASSWORD_MIN)
    }
    expect(new Set(COMMON_PASSWORDS).size).toBe(COMMON_PASSWORDS.length)
  })

  it('is never imported by the app or by password.ts, so it stays out of the app bundle', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))
    const app = files('src').filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f))
    for (const f of [...app, 'supabase/functions/_shared/password.ts']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/common-passwords/)
  })
})

describe('readPassword (a password in a sign-in request)', () => {
  it('takes any text of 1 to 64 characters, as typed', () => {
    expect(readPassword(' spaced out ')).toBe(' spaced out ')
    expect(readPassword('x')).toBe('x')
    expect(readPassword('x'.repeat(PASSWORD_MAX))).toBe('x'.repeat(PASSWORD_MAX))
  })

  it('anything else can be nobody\'s password', () => {
    for (const bad of [undefined, null, '', 42, 'x'.repeat(PASSWORD_MAX + 1), ['a']]) expect(readPassword(bad)).toBeNull()
  })
})

describe('passwordSecret (what the database stores the bcrypt hash of)', () => {
  const pepper = 'made-up-test-pepper-0123456789abcdef'

  it("is the PIN derivation of 'password:' and the password, so it can never equal a PIN's", async () => {
    expect(await passwordSecret('harbour lights 7', pepper)).toBe(await pinPassword('password:harbour lights 7', pepper))
    expect(await passwordSecret('58203917x', pepper)).not.toBe(await pinPassword('58203917x', pepper))
  })

  it('normalises to NFC first, so the same password typed on any device matches', async () => {
    expect(await passwordSecret('café au lait', pepper)).toBe(await passwordSecret('café au lait', pepper))
  })
})

describe('newTempPassword (a fruit and 4 numbers)', () => {
  it('uses a fixed list of about 30 plain lower-case fruit, 4 to 10 letters, none a prefix of another', () => {
    expect(TEMP_DIGITS).toBe(4)
    expect(TEMP_FRUIT.length).toBeGreaterThanOrEqual(25)
    expect(new Set(TEMP_FRUIT).size).toBe(TEMP_FRUIT.length)
    for (const fruit of TEMP_FRUIT) {
      expect(fruit).toMatch(/^[a-z]{4,10}$/)
      for (const other of TEMP_FRUIT) if (other !== fruit) expect(other.startsWith(fruit)).toBe(false)
    }
  })

  it('is a list fruit then exactly 4 digits, and is shaped like a temporary password', () => {
    for (let i = 0; i < 200; i++) {
      const temp = newTempPassword()
      const fruit = temp.replace(/[0-9]+$/, '')
      expect(TEMP_FRUIT).toContain(fruit)
      expect(temp.slice(fruit.length)).toMatch(/^[0-9]{4}$/)
      expect(isTempShaped(temp)).toBe(true)
    }
  })

  it('throws away random values past the last whole multiple, so every fruit and number is equally likely', () => {
    expect(RANDOM_LIMIT(TEMP_FRUIT.length)).toBe(Math.floor(2 ** 32 / TEMP_FRUIT.length) * TEMP_FRUIT.length)
    expect(RANDOM_LIMIT(10_000)).toBe(4_294_960_000)
    const values = [RANDOM_LIMIT(TEMP_FRUIT.length), 2 ** 32 - 1, 7, RANDOM_LIMIT(10_000), 42]
    expect(newTempPassword((b) => b.fill(values.shift()!))).toBe(`${TEMP_FRUIT[7]}0042`)
    expect(values).toEqual([])
  })

  it('uses every fruit (secure random numbers, many runs)', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 3000; i++) seen.add(newTempPassword().replace(/[0-9]+$/, ''))
    expect(seen.size).toBe(TEMP_FRUIT.length)
  })

  it('a temporary password never passes as a password of their own', () => {
    expect(passwordProblem(newTempPassword(), { email })).toBe("Choose a password that isn't a fruit and numbers.")
  })
})

describe('isTempShaped', () => {
  it('is a list fruit followed by digits, in any case', () => {
    expect(isTempShaped('kiwi1')).toBe(true)
    expect(isTempShaped('KIWI0000')).toBe(true)
    expect(isTempShaped('kiwi')).toBe(false)
    expect(isTempShaped('kiwi 1234')).toBe(false)
    expect(isTempShaped('kiwifruit1234')).toBe(false)
    expect(isTempShaped('1234kiwi')).toBe(false)
  })
})

describe('emailKey (what an email\'s keyed hash is made from)', () => {
  it('is the email trimmed and in lower case, as readWorkEmail stores it, so every function hashes the same text', () => {
    expect(emailKey(' Rosie@Example.COM ')).toBe('email:rosie@example.com')
    for (const typed of ['rosie@example.com', '  ROSIE@example.com', 'Rosie@Example.Com\t']) expect(emailKey(typed)).toBe(`email:${readWorkEmail(typed)}`)
  })
})
