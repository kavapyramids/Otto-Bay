// The pure parts of issue-passwords.mjs: `node --test scripts/issue-passwords.test.mjs`. Touches no database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { args, argsProblem, decide, expiryWords, outLine, parseList, pathProblem, REPO } from './issue-passwords.mjs'
import { isTempShaped, newTempPassword } from '../supabase/functions/_shared/password.ts'

test('uses the shared temporary password maker from _shared/password.ts, not a copy of its own', async () => {
  const script = await import('./issue-passwords.mjs')
  assert.equal(script.newTempPassword, undefined)
  assert.equal(script.TEMP_FRUIT, undefined)
  assert.match(newTempPassword(), /^[a-z]+[0-9]{4}$/)
  assert.equal(isTempShaped(newTempPassword()), true)
})

const pepper = 'p'.repeat(40)
const digest = createHash('sha256').update(pepper).digest('hex')
const env = { VITE_SUPABASE_URL: 'https://abcdefgh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', PIN_PEPPER: pepper }
const list = join(tmpdir(), 'people.txt')
const out = join(tmpdir(), 'passwords.txt')
const argv = (...more) => ['node', 'issue-passwords.mjs', '--project', 'abcdefgh', '--pepper-sha256', digest, '--list', list, '--out', out, ...more]

test('takes good arguments', () => {
  assert.equal(argsProblem(argv(), env), null)
  assert.equal(argsProblem(argv('--dry-run'), env), null)
})

test('refuses the wrong project, a missing or wrong pepper and a bad digest', () => {
  assert.match(argsProblem(argv(), { ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }), /Missing/)
  assert.match(argsProblem(argv(), { ...env, VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }), /--project local/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: undefined }), /PIN_PEPPER/)
  assert.match(argsProblem(argv(), { ...env, PIN_PEPPER: 'q'.repeat(40) }), /doesn't match/)
  assert.match(argsProblem(argv().map((a) => (a === digest ? 'abc' : a)), env), /--pepper-sha256/)
})

test('refuses a list or out file inside the project folder, or none', () => {
  assert.match(pathProblem(undefined, 'list'), /Give --list/)
  assert.match(pathProblem(join(REPO, 'people.txt'), 'list'), /inside the project folder/)
  assert.match(pathProblem(join(REPO, 'docs', 'x', 'out.txt'), 'out'), /--out is inside/)
  assert.match(pathProblem(REPO.toUpperCase(), 'out'), /inside/)
  assert.equal(pathProblem(join(REPO, '..', 'Private', 'people.txt'), 'list'), null)
  assert.match(argsProblem(argv().map((a) => (a === out ? join(REPO, 'out.txt') : a)), env), /--out is inside/)
})

test('reads the list: login, work email, comments and blank lines skipped, the email cleaned', () => {
  assert.deepEqual(parseList('# staff\n\nana, Ana@Example.com \r\nbo,bo@example.com\n'), {
    people: [
      { login: 'ana', email: 'ana@example.com' },
      { login: 'bo', email: 'bo@example.com' },
    ],
  })
})

test('a bad line is named by its number and login, never its email', () => {
  const { problems } = parseList('ana\nBo,bo@example.com\ncy,not-an-email\ndi,di@example.com,extra\nek,ek@example.com\nek,ek2@example.com\nfi,ek@example.com')
  assert.equal(problems.length, 6)
  assert.match(problems[0], /^Line 1 \(ana\): that isn't a work email/)
  assert.match(problems[1], /^Line 2:/)
  assert.match(problems[2], /^Line 3 \(cy\): that isn't a work email/)
  assert.match(problems[4], /^Line 6 \(ek\): this login is on the list twice/)
  assert.match(problems[5], /^Line 7 \(fi\): this email is on the list twice/)
  for (const words of problems) assert.doesNotMatch(words, /@/)
})

test('--reissue may name several people', () => {
  assert.deepEqual(args(argv('--reissue', 'ana', '--reissue', 'bo'), 'reissue'), ['ana', 'bo'])
})

test('refuses an unknown login, the admin and a turned-off login', () => {
  const ana = { login: 'ana', email: 'ana@example.com' }
  assert.equal(decide(ana, undefined, 'none', false).act, 'refuse')
  assert.equal(decide(ana, { role: 'admin', active: true }, 'none', true).act, 'refuse')
  assert.equal(decide(ana, { role: 'sales', active: false }, 'none', true).act, 'refuse')
})

test('skips their own password or a live first-time one; issues for none or expired; --reissue replaces', () => {
  const ana = { login: 'ana', email: 'ana@example.com' }
  const row = { role: 'groomer', active: true }
  assert.equal(decide(ana, row, 'own', false).act, 'skip')
  assert.equal(decide(ana, row, 'temporary', false).act, 'skip')
  assert.deepEqual(decide(ana, row, 'none', false), { act: 'issue', why: 'new', reissue: false })
  assert.equal(decide(ana, row, 'expired', false).reissue, false)
  assert.equal(decide(ana, row, 'expired', false).act, 'issue')
  assert.deepEqual(decide(ana, row, 'own', true), { act: 'issue', why: 'replacing their password (--reissue)', reissue: true })
})

test('the out line: login, email, password and the expiry in yard time, with no commas in the date', () => {
  assert.equal(expiryWords('2026-12-06T02:00:00Z'), 'Sun 6 Dec 2026 3:00 pm')
  assert.equal(outLine({ login: 'ana', email: 'ana@example.com' }, 'feijoa0427', '2026-12-06T02:00:00Z'), 'ana, ana@example.com, feijoa0427, Sun 6 Dec 2026 3:00 pm\n')
})
