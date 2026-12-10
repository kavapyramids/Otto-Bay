// Makes KP's admin login (Phase 13), or gives it a new PIN when it already exists (the forgotten-PIN path: the admin
// has no work email and no Forgot PIN, and nobody can reset it from the app). The PIN is typed twice at a hidden
// prompt in this terminal: it is never an argument or an environment variable, never shown, logged or written to a
// file. Run it only after the Phase 13 migration (the admin role) is applied, with Karlos's OK. Type a fresh random
// 8-number PIN, never one that has been written or said anywhere; the script refuses dates, repeats and runs.
//
// Run it in PowerShell. Git Bash's own window (mintty) often gives node no terminal, so the hidden prompt refuses to
// start there; if you must use Git Bash, put `winpty` in front of `node`.
// Put the pepper in this shell's environment from your saved copy, so it never lands in the shell history:
//   PowerShell:  $env:PIN_PEPPER = (Get-Content '<path to your saved copy>' -Raw).Trim()
//   Git Bash:    read -rs PIN_PEPPER && export PIN_PEPPER      (then paste it; nothing is shown)
// Then, with the SHA-256 that `supabase secrets list` shows for PIN_PEPPER on the project you mean, the first time
// (makes the login):
//   node --env-file=.env.local scripts/create-admin.mjs --project <project ref> --login <admin login> --pepper-sha256 <digest> --new
// and later, for a new PIN, the same without --new. Without --new it refuses a login that doesn't exist (so a misspelt
// --login never makes a second admin); with --new it refuses one that does.
// --pepper-sha256 only proves your saved copy matches the digest you pass, not that the digest is that project's: take
// it from `supabase secrets list` for the right project, or the login gets a password the PIN functions can't match.
// It refuses and changes nothing unless the SHA-256 of the pepper you gave (trimmed) is that digest, the project
// matches VITE_SUPABASE_URL (`local` for the local stack), the admin role exists, the login is right for --new, and the
// PIN is 8 numbers, typed the same twice and nobody else's. A login with that name that isn't an admin is refused too. Afterwards clear the pepper:
// `Remove-Item Env:PIN_PEPPER` (PowerShell) or `unset PIN_PEPPER`.
//
// The login is made exactly as the PIN functions leave a fresh 8-number login (_shared/guard.ts): Auth password
// pinPassword(PIN, PIN_PEPPER), app_metadata pin_hmac true and pin_short false, a <login>@groomersbay.test Auth email,
// and a staff row with role admin, active, no work email. Its name is the login with a capital ("karlos" is Karlos).
// Check for the pure parts: `node --test scripts/create-admin.test.mjs`.
//
// Test-copy mode (Karlos's call, 10 Dec 2026; he may change it): `--test-copy` lets scripts/livelike.sh make ONE test
// admin on the live-like test copy with no prompt. The PIN is made here from a secure random source, checked by the
// same rules as a typed one, never shown, and appended to the --out file (the copy's logins file) as one line. It runs
// only when every check in testCopyProblem passes as well as the usual ones: the env opt-in livelike.sh sets, --project
// local, VITE_SUPABASE_URL exactly the copy's loopback gateway, --login testadmin, --new (it never resets a PIN) and an
// --out file outside every git repository. Anything else refuses and changes nothing. The real admin is still made only
// at the hidden prompt above.

import { createClient } from '@supabase/supabase-js'
import { createHash, randomInt } from 'node:crypto'
import { appendFileSync, closeSync, openSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isNewPin, isWeakPin, NEW_PIN_SHAPE, legacyPin, PIN_LENGTH, pinMark, pinPassword, readPepper, WEAK_PIN } from '../supabase/functions/_shared/guard.ts'
import { pathProblem } from './issue-passwords.mjs'

/** Same as the staff_login_format check in the database. */
const LOGIN = /^[a-z][a-z0-9]{0,23}$/
/** The admin's rank (Phase 13 advisor's call: above the general manager's 3). */
const ADMIN_RANK = 4

/** The value after --name in argv, or undefined. */
export const arg = (argv, name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined)

/** The project a Supabase URL points at: `local` for the local stack, else the first part of the host. */
export function projectFor(url) {
  const host = new URL(url).hostname
  return host === '127.0.0.1' || host === 'localhost' ? 'local' : host.split('.')[0]
}

/** Why the arguments can't be used, or null. Nothing is changed before these all pass. */
export function argsProblem(argv, env) {
  if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.'
  const target = projectFor(env.VITE_SUPABASE_URL)
  if (arg(argv, 'project') !== target) return `This makes the admin login. Run it with --project ${target} if that is the project you mean (VITE_SUPABASE_URL points at it).`
  const pepper = readPepper(env.PIN_PEPPER, 'create-admin')
  if (!pepper) return 'Put PIN_PEPPER in this shell from your saved copy (see the top of this script).'
  const digest = arg(argv, 'pepper-sha256')?.trim().toLowerCase()
  if (!digest || !/^[0-9a-f]{64}$/.test(digest)) return 'Give --pepper-sha256 <digest>: the SHA-256 `supabase secrets list` shows for PIN_PEPPER.'
  if (createHash('sha256').update(pepper).digest('hex') !== digest) {
    return "PIN_PEPPER doesn't match the digest Supabase holds. Nothing was changed: check your saved copy (no spaces or newline)."
  }
  if (!LOGIN.test(arg(argv, 'login') ?? '')) return 'Name the login with --login <login>: a lowercase letter, then up to 23 letters or digits.'
  return null
}

/** Why these two typed PINs can't be used, or null. Never repeats the PIN. */
export function pinProblem(first, second) {
  if (!isNewPin(first)) return NEW_PIN_SHAPE
  if (isWeakPin(first)) return WEAK_PIN
  if (first !== second) return "The two PINs didn't match. Nothing was changed."
  return null
}

/**
 * Why this login can't be used, or null. `existing` is the staff row with that login, or null. Making a new admin needs
 * --new, so a misspelt --login never makes a second one; --new never touches a login that exists.
 */
export function loginProblem(login, existing, isNew) {
  if (existing && existing.role !== 'admin') return `${login} is already a login and not an admin. Nothing was changed.`
  if (!existing && !isNew) return `No admin login named ${login}. Add --new to make one. Nothing was changed.`
  if (existing && isNew) return `${login} already exists. Leave out --new to set a new PIN.`
  return null
}

/** "karlos" is Karlos. */
export const nameFor = (login) => login[0].toUpperCase() + login.slice(1)

/** The env opt-in only scripts/livelike.sh sets, with its one value. */
export const TEST_COPY_ENV = 'OTTOBAY_LIVELIKE_TEST_ADMIN'
export const TEST_COPY_OPT_IN = 'make-the-test-copy-admin'
/** The only login test-copy mode makes (shown as Testadmin; no real person's login). */
export const TEST_ADMIN_LOGIN = 'testadmin'
/** The live-like copy's gateway on loopback (scripts/livelike.sh API), exactly. */
const TEST_COPY_URLS = ['http://127.0.0.1:55321', 'http://localhost:55321']

/** Why test-copy mode can't run, or null. Checked after argsProblem (pepper digest, project and URL agree). */
export function testCopyProblem(argv, env, repo) {
  const no = (why) => `--test-copy refused: ${why} Nothing was changed.`
  if (env[TEST_COPY_ENV] !== TEST_COPY_OPT_IN) return no('it runs only from scripts/livelike.sh on the test copy.')
  if (arg(argv, 'project') !== 'local') return no('it needs --project local.')
  if (!TEST_COPY_URLS.includes(env.VITE_SUPABASE_URL)) return no("VITE_SUPABASE_URL is not the test copy's loopback gateway.")
  if (arg(argv, 'login') !== TEST_ADMIN_LOGIN) return no(`it makes only the login ${TEST_ADMIN_LOGIN}.`)
  if (!argv.includes('--new')) return no('it only makes the test admin (--new); it never sets a new PIN.')
  const out = pathProblem(arg(argv, 'out'), 'out', repo)
  return out ? no(out) : null
}

/** A random 8-number PIN the typed-PIN rules accept. `random` is for the test. */
export function randomPin(random = () => randomInt(0, 10 ** PIN_LENGTH)) {
  for (;;) {
    const pin = String(random()).padStart(PIN_LENGTH, '0')
    if (!pinProblem(pin, pin)) return pin
  }
}

/** Reads a line from the terminal without showing it. Ctrl+C cancels. */
function askHidden(question) {
  return new Promise((done, fail) => {
    const { stdin, stdout } = process
    let value = ''
    const finish = (error) => {
      stdin.off('data', onData)
      stdin.setRawMode(false)
      stdin.pause()
      stdout.write('\n')
      if (error) fail(error)
      else done(value)
    }
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return finish()
        if (ch === '\u0003') return finish(new Error('Cancelled. Nothing was changed.'))
        value = ch === '\u007f' || ch === '\b' ? value.slice(0, -1) : value + ch
      }
    }
    stdout.write(question)
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.on('data', onData)
    stdin.resume()
  })
}

const fail = (words) => {
  console.error(words)
  process.exit(1)
}

async function main() {
  const { argv, env } = process
  const problem = argsProblem(argv, env)
  if (problem) fail(problem)
  const testCopy = argv.includes('--test-copy')
  if (testCopy) {
    const refused = testCopyProblem(argv, env)
    if (refused) fail(refused)
  } else if (!process.stdin.isTTY) fail('Run this in your own terminal: the PIN is typed at a hidden prompt.')
  const pepper = readPepper(env.PIN_PEPPER, 'create-admin')
  const login = arg(argv, 'login')
  const db = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

  // The admin role exists only once the Phase 13 migration is applied; before that Postgres refuses the value (22P02).
  const { error: roleError } = await db.from('staff').select('id', { head: true, count: 'exact' }).eq('role', 'admin')
  if (roleError?.code === '22P02') fail('The database has no admin role yet. Apply the Phase 13 migration first. Nothing was changed.')
  if (roleError) fail(`Could not read the staff list: ${roleError.message}`)
  const { data: existing, error: findError } = await db.from('staff').select('id, name, role').eq('login', login).maybeSingle()
  if (findError) fail(`Could not read the staff list: ${findError.message}`)
  const loginWords = loginProblem(login, existing, argv.includes('--new'))
  if (loginWords) fail(loginWords)

  // Nobody else's PIN, in either form (the same check manage-staff makes; the words never say whose).
  const inUse = async (pin, password) => {
    const { data, error } = await db.rpc('pin_in_use', { p_password: password, p_pin: legacyPin(pin) })
    if (error) fail(`Could not check the PIN is free: ${error.message}`)
    return data === true
  }

  let pin, password
  if (testCopy) {
    // The logins file must take a line before the login is made, or its PIN would have nowhere to go.
    closeSync(openSync(arg(argv, 'out'), 'a', 0o600))
    do {
      pin = randomPin()
      password = await pinPassword(pin, pepper)
    } while (await inUse(pin, password))
  } else {
    // Only then the PIN, checked before it goes anywhere: a weak or mistyped one never reaches the database.
    pin = await askHidden(existing ? `New 8-number PIN for ${existing.name}: ` : `8-number PIN for the new admin login ${login}: `)
    const again = await askHidden('Type it again: ')
    const pinWords = pinProblem(pin, again)
    if (pinWords) fail(pinWords)
    password = await pinPassword(pin, pepper)
    if (await inUse(pin, password)) fail('That PIN is taken. Choose a different one. Nothing was changed.')
  }
  const stored = { password, app_metadata: pinMark(pin) }

  if (existing) {
    const { error: setError } = await db.auth.admin.updateUserById(existing.id, stored)
    if (setError) fail(`Could not set the PIN: ${setError.message}`)
    const { error: endError } = await db.rpc('end_sessions', { p_user: existing.id })
    if (endError) console.error(`The PIN is set, but signing ${existing.name} out elsewhere failed: ${endError.message}`)
    // In the staff history as their own PIN reset, like recover-gm.mjs and Forgot PIN.
    const { error: logError } = await db.from('task_log').insert({ staff_id: existing.id, action: 'pin_reset', target_staff_id: existing.id })
    if (logError) console.error(`The PIN is set, but the history row failed: ${logError.message}`)
    console.log(`New PIN set for ${existing.name}, and signed out everywhere. Sign in with it.`)
    return
  }

  const name = nameFor(login)
  const made = await db.auth.admin.createUser({ email: `${login}@groomersbay.test`, ...stored, email_confirm: true, user_metadata: { name } })
  if (made.error) fail(`Could not make the login: ${made.error.message}`)
  const id = made.data.user.id
  const { error: rowError } = await db.from('staff').insert({ id, login, name, role: 'admin', rank: ADMIN_RANK, active: true })
  if (rowError) {
    // No staff row, so the Auth login goes too.
    const { error: undo } = await db.auth.admin.deleteUser(id)
    if (undo) {
      fail(`Could not add the staff row: ${rowError.message}. Removing the new Auth login failed too (${undo.message}). ` +
        `To clean up, delete the Auth user ${login}@groomersbay.test in the Supabase dashboard (Authentication, Users), then run this again.`)
    }
    fail(`Could not add the staff row: ${rowError.message}. Nothing was left behind.`)
  }
  const { error: logError } = await db.from('task_log').insert({ staff_id: id, action: 'staff_added', target_staff_id: id })
  if (logError) console.error(`The login is made, but the history row failed: ${logError.message}`)
  // Same four fields as the first-time password lines (login, work email, secret, expiry). Never printed.
  if (testCopy) appendFileSync(arg(argv, 'out'), `${login}, no work email (PIN only), ${pin}, no expiry\n`, { mode: 0o600 })
  console.log(`Admin login ${login} (${name}) is made. ${testCopy ? 'Its PIN is in the logins file.' : 'Sign in with its PIN.'}`)
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main().catch((e) => fail(e instanceof Error ? e.message : 'Something went wrong. Nothing was changed.'))
}
