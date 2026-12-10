// The pure parts of create-admin.mjs: `node --test scripts/create-admin.test.mjs`. Touches no database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { chmodSync, closeSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { argsProblem, loginProblem, nameFor, pinProblem, projectFor, randomPin, TEST_COPY_ENV, TEST_COPY_OPT_IN, testCopyProblem } from './create-admin.mjs'
import { openOut } from './issue-passwords.mjs'
import { isNewPin, isWeakPin } from '../supabase/functions/_shared/guard.ts'

test('uses the shared weak-PIN rule from guard.ts, not a copy of its own', async () => {
  const script = await import('./create-admin.mjs')
  assert.equal(script.isWeakPin, undefined)
  assert.equal(isWeakPin('12345678'), true)
})

const pepper = 'p'.repeat(40)
const digest = createHash('sha256').update(pepper).digest('hex')
const env = { VITE_SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', PIN_PEPPER: pepper }
const argv = (...more) => ['node', 'create-admin.mjs', '--project', 'abcdefgh', '--login', 'karlos', '--pepper-sha256', digest, ...more]

test('names the project from the URL, local for the local stack', () => {
  assert.equal(projectFor('https://abcdefgh.supabase.co'), 'abcdefgh')
  assert.equal(projectFor('http://127.0.0.1:54321'), 'local')
  assert.equal(projectFor('http://localhost:54321'), 'local')
})

test('takes good arguments', () => {
  assert.equal(argsProblem(argv(), env), null)
  assert.equal(argsProblem(argv().map((a) => (a === digest ? digest.toUpperCase() : a)), env), null)
})

test('refuses the wrong project, a missing or wrong pepper, a bad digest and a bad login', () => {
  assert.match(argsProblem(argv(), { ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }), /Missing/)
  assert.match(argsProblem(['node', 'x', '--project', 'local', '--login', 'karlos', '--pepper-sha256', digest], env), /--project abcdefgh/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: undefined }), /PIN_PEPPER/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: 'q'.repeat(40) }), /doesn't match/)
  assert.match(argsProblem(['node', 'x', '--project', 'abcdefgh', '--login', 'karlos', '--pepper-sha256', 'abc'], env), /--pepper-sha256/)
  for (const login of [undefined, 'Karlos', '9karlos', 'a'.repeat(25), 'kar los']) {
    const args = ['node', 'x', '--project', 'abcdefgh', '--pepper-sha256', digest, ...(login === undefined ? [] : ['--login', login])]
    assert.match(argsProblem(args, env), /--login/)
  }
})

test('a PIN is exactly 8 numbers, typed the same twice, and the words never repeat it', () => {
  assert.equal(pinProblem('48261975', '48261975'), null)
  for (const bad of ['1234567', '123456789', '1234567a', '', ' 12345678']) assert.equal(pinProblem(bad, bad), 'A PIN is 8 numbers.')
  const words = pinProblem('48261975', '48261976')
  assert.match(words, /didn't match/)
  assert.ok(!words.includes('4826197'))
})

test('a weak PIN is refused: dates, repeats and runs, and the words never repeat it', () => {
  const weak = [
    '25121999', '01012000', '31122099', // DDMMYYYY
    '12251999', '02292000', // MMDDYYYY
    '19991225', '20000101', '19000131', // YYYYMMDD
    '00000000', '77777777', // one digit
    '12341234', '90019001', // a 4-number block twice
    '12121212', '09090909', // a 2-number block four times
    '12345678', '23456789', '87654321', '90123456', '89012345', '32109876', // runs up or down, wrapping too
    '11122233', '12344321', '11223344', '14725836', '12369874', '13572468', // few digits, palindrome, pairs, keypad, common
  ]
  for (const pin of weak) {
    const words = pinProblem(pin, pin)
    assert.equal(words, 'Pick a random 8-number PIN, not a date, a repeat or a run.', pin)
    assert.ok(!words.includes(pin.slice(0, 4)))
  }
  // Patterns that only look like the above: no real date (month 13, year 1899 or 2100), not a repeat, not a run.
  for (const pin of ['48261975', '59372816', '10293847', '13141999', '25121899', '01012109', '12341235', '12345679']) {
    assert.equal(pinProblem(pin, pin), null, pin)
  }
})

test('names the login with a capital', () => {
  assert.equal(nameFor('karlos'), 'Karlos')
})

test('test-copy mode runs only with the opt-in, --project local, the copy loopback gateway, testadmin and --new', () => {
  const copyEnv = { VITE_SUPABASE_URL: 'http://127.0.0.1:55321', [TEST_COPY_ENV]: TEST_COPY_OPT_IN }
  const out = join(tmpdir(), 'ottobay-test-admin-logins.txt')
  const copyArgv = (project = 'local', login = 'testadmin', ...more) =>
    ['node', 'x', '--project', project, '--login', login, '--new', '--test-copy', '--out', out, ...more]
  assert.equal(testCopyProblem(copyArgv(), copyEnv), null)
  assert.equal(testCopyProblem(copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://localhost:55321' }), null)
  const refused = [
    [copyArgv(), { ...copyEnv, [TEST_COPY_ENV]: undefined }],
    [copyArgv(), { ...copyEnv, [TEST_COPY_ENV]: 'yes' }],
    [copyArgv('abcdefgh'), copyEnv],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'https://abcdefgh.supabase.co' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://10.0.0.5:55321' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://127.0.0.1:55321.example.com' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://127.0.0.1:55321@evil.host' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://127.0.0.1:55321/' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'http://LOCALHOST:55321' }],
    [copyArgv(), { ...copyEnv, VITE_SUPABASE_URL: 'HTTP://127.0.0.1:55321' }],
    [copyArgv('local', 'karlos'), copyEnv],
    [copyArgv().filter((a) => a !== '--new'), copyEnv],
    [copyArgv().slice(0, -2), copyEnv],
  ]
  for (const [a, e] of refused) assert.match(testCopyProblem(a, e), /^--test-copy refused: .* Nothing was changed\.$/)
})

test('the test-copy PIN is 8 numbers the weak-PIN rule accepts, and skips weak draws', () => {
  for (let i = 0; i < 5000; i++) {
    const pin = randomPin()
    assert.ok(isNewPin(pin) && !isWeakPin(pin))
  }
  const draws = [12345678, 0, 20000101, 48261975]
  assert.equal(randomPin(() => draws.shift()), '48261975')
  assert.equal(randomPin(() => 4826197), '04826197')
})

test('a new admin needs --new, and --new never touches an existing login', () => {
  const admin = { role: 'admin' }
  assert.equal(loginProblem('karlos', null, true), null)
  assert.equal(loginProblem('karlos', admin, false), null)
  assert.equal(loginProblem('karlso', null, false), 'No admin login named karlso. Add --new to make one. Nothing was changed.')
  assert.equal(loginProblem('karlos', admin, true), 'karlos already exists. Leave out --new to set a new PIN.')
  for (const isNew of [false, true]) {
    assert.equal(loginProblem('rosie', { role: 'sales' }, isNew), 'rosie is already a login and not an admin. Nothing was changed.')
  }
})

test('the out file is opened once, and refused when a link, a folder or readable by others', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ottobay-out-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const posix = process.platform !== 'win32'
  const fresh = join(dir, 'fresh.txt')
  closeSync(openOut(fresh))
  if (posix) assert.equal(statSync(fresh).mode & 0o077, 0)
  assert.throws(() => openOut(dir), /can't be used/)
  if (!posix) return
  const open = join(dir, 'open.txt')
  writeFileSync(open, '')
  chmodSync(open, 0o640)
  assert.throws(() => openOut(open), /group or others/)
  const link = join(dir, 'link.txt')
  symlinkSync(fresh, link)
  assert.throws(() => openOut(link), /it is a link/)
})
