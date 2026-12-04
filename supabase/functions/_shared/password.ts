/**
 * The password rules (Phase 27, docs/handoffs/phase-27.md sections 6 and 7): the words for a refused password, the
 * temporary ("first-time") password's format, and the peppered secret the database stores a bcrypt hash of.
 * Imported by pin-sign-in and manage-staff (and later the app and scripts/issue-passwords.mjs). Not by forgot-pin, so
 * a change here never needs it redeployed. No Deno globals here, so Vitest tests it.
 * The durations and the 5-wrong-tries rule are not here: they live in the database (private.temp_password_*).
 */

import { pinPassword } from './guard.ts'

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 64

/** How many numbers follow the fruit (Karlos, 4 Dec 2026). 30 fruit x 10^4 is 300,000 temporary passwords. */
export const TEMP_DIGITS = 4

/** Plain lower-case fruit, 4 to 10 letters, none the start of another, so one read aloud can't be misheard as another. */
export const TEMP_FRUIT: readonly string[] = [
  'apple', 'apricot', 'avocado', 'banana', 'blueberry', 'cherry', 'coconut', 'feijoa', 'grape', 'guava',
  'kiwi', 'kumquat', 'lemon', 'lime', 'lychee', 'mandarin', 'mango', 'melon', 'nectarine', 'orange',
  'papaya', 'peach', 'pear', 'persimmon', 'pineapple', 'plum', 'quince', 'raspberry', 'tamarillo', 'tangelo',
]

/** Common passwords of 8 or more characters (lower case) that the other rules don't already catch. */
const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'qwertyui', 'qwertyuiop',
  'qwerty12', 'qwerty123', 'asdfghjk', 'asdfghjkl', 'zxcvbnm1', 'iloveyou', 'sunshine', 'princess', 'football',
  'baseball', 'superman', 'starwars', 'whatever', 'trustno1', 'welcome1', 'welcome123', 'letmein1', 'letmein123',
  'abc12345', 'abcd1234', 'abcdefgh', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'dragon123', 'monkey123', 'master123',
  'admin123', 'administrator', 'changeme', 'changeme1', 'computer', 'internet', 'michelle', 'jennifer', 'shadow123',
  'ottobay', 'ottobay1', 'ottobay123', 'groomer1', 'groomers', 'groomer123', 'carwash1', 'carwash123',
])

/** The words for each refusal. Never repeat the password. */
export const PASSWORD_WORDS = {
  short: `A password needs at least ${PASSWORD_MIN} characters.`,
  long: `A password can have at most ${PASSWORD_MAX} characters.`,
  digits: "A password can't be only numbers.",
  common: 'That password is too common. Choose another.',
  temp: "Choose a password that isn't a fruit and numbers.",
  email: "Don't use your work email as your password.",
  same: 'Choose a new password, not your first-time password.',
} as const

const TEMP_SHAPE = new RegExp(`^(${TEMP_FRUIT.join('|')})[0-9]+$`)

/** A list fruit followed by digits, in any case: the shape of a temporary password. */
export const isTempShaped = (password: string): boolean => TEMP_SHAPE.test(password.toLowerCase())

/** Characters, not UTF-16 units, after NFC (so an accent typed as two parts counts once). */
const length = (text: string) => [...text.normalize('NFC')].length

/**
 * The words for a password someone wants as their own, or null when it is fine. `email` is their work email (the
 * part before the @ is refused); `temporary` the first-time password they are replacing (the database also checks it).
 */
export function passwordProblem(password: unknown, { email, temporary }: { email: string | null; temporary?: string }): string | null {
  if (typeof password !== 'string' || length(password) < PASSWORD_MIN) return PASSWORD_WORDS.short
  if (length(password) > PASSWORD_MAX) return PASSWORD_WORDS.long
  if (/^[0-9]+$/.test(password)) return PASSWORD_WORDS.digits
  const lower = password.normalize('NFC').toLowerCase()
  if (COMMON.has(lower)) return PASSWORD_WORDS.common
  if (isTempShaped(password)) return PASSWORD_WORDS.temp
  const work = email?.trim().toLowerCase()
  if (work && (lower === work || lower === work.split('@')[0])) return PASSWORD_WORDS.email
  if (temporary !== undefined && password.normalize('NFC') === temporary.normalize('NFC')) return PASSWORD_WORDS.same
  return null
}

/**
 * A password from a request, exactly as typed, or null when it can't be anyone's (not text, empty, or over
 * PASSWORD_MAX characters). A null gets the plain wrong reply and isn't counted (it tests no real password).
 */
export function readPassword(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && length(value) <= PASSWORD_MAX ? value : null
}

/**
 * What the database gets for a password: pinPassword of 'password:' and the password (NFC), with PIN_PEPPER. The prefix
 * keeps it apart from every PIN's value; the database stores only a bcrypt hash of it (private.staff_passwords).
 */
export const passwordSecret = (password: string, pepper: string): Promise<string> => pinPassword(`password:${password.normalize('NFC')}`, pepper)

/**
 * The text an email's keyed hash is made from (keyedHash with the service key): the email trimmed and in lower case,
 * as readWorkEmail and public.staff_emails hold it, so pin-sign-in's limits and manage-staff's clear-up name one key.
 */
export const emailKey = (email: string): string => `email:${email.trim().toLowerCase()}`

/** The last whole multiple of n at or below 2^32: random values at or past it are thrown away, so no pick comes up more often. */
export const RANDOM_LIMIT = (n: number): number => Math.floor(2 ** 32 / n) * n

type Random = (buf: Uint32Array<ArrayBuffer>) => Uint32Array

/** A number from 0 to n - 1, every one equally likely, from the platform's secure random numbers. */
function below(n: number, random: Random): number {
  const buf = new Uint32Array(1)
  for (;;) {
    const value = random(buf)[0]
    if (value < RANDOM_LIMIT(n)) return value % n
  }
}

/** A new temporary password: a fruit from TEMP_FRUIT and TEMP_DIGITS numbers (feijoa0427). */
export function newTempPassword(random: Random = (buf) => crypto.getRandomValues(buf)): string {
  const fruit = TEMP_FRUIT[below(TEMP_FRUIT.length, random)]
  return fruit + String(below(10 ** TEMP_DIGITS, random)).padStart(TEMP_DIGITS, '0')
}
