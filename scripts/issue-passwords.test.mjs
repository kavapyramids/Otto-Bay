// The pure parts of issue-passwords.mjs: `node --test scripts/issue-passwords.test.mjs`. Touches no database.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { args, argsProblem, decide, expiryWords, gitAbove, outLine, parseList, pathProblem, realPath, REPO, syncedBy } from './issue-passwords.mjs'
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
  assert.match(pathProblem(join(REPO, 'docs', 'out.txt'), 'out'), /--out is inside/)
  assert.match(pathProblem(REPO.toUpperCase(), 'out', REPO, (d) => d, () => false, () => undefined), /inside/)
  assert.equal(pathProblem(join(tmpdir(), 'people.txt'), 'list'), null)
  assert.match(pathProblem(join(tmpdir(), 'no-such-folder-p27', 'people.txt'), 'list'), /folder doesn't exist/)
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

test('compares real paths: a link or short name that leads into the project is still inside it', () => {
  const link = resolve(tmpdir(), 'looks-outside')
  const real = (dir) => (dir === link ? REPO : dir)
  assert.equal(realPath(join(link, 'out.txt'), real), join(REPO, 'out.txt'))
  assert.match(pathProblem(join(link, 'out.txt'), 'out', REPO, real, () => false), /--out is inside the project folder/)
})

test('refuses a path under any folder with a .git entry, however far up, and finds none outside', () => {
  const top = resolve(tmpdir(), 'other-repo')
  const has = (p) => p === join(top, '.git')
  assert.equal(gitAbove(join(top, 'a', 'b', 'out.txt'), has), top)
  assert.equal(gitAbove(join(tmpdir(), 'out.txt'), () => false), null)
  assert.match(pathProblem(join(top, 'a', 'out.txt'), 'out', REPO, (d) => d, has), /inside a git repository/)
  const dir = mkdtempSync(join(tmpdir(), 'p27-git-'))
  try {
    mkdirSync(join(dir, '.git'))
    mkdirSync(join(dir, 'private'))
    assert.match(pathProblem(join(dir, 'private', 'people.txt'), 'list'), /--list is inside a git repository/)
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test('knows a OneDrive, Dropbox or Google Drive folder by the Windows OneDrive variables or by its name', () => {
  const root = resolve(tmpdir(), 'Synced')
  assert.equal(syncedBy(join(root, 'Private', 'out.txt'), { OneDrive: root }), 'OneDrive')
  assert.equal(syncedBy(join(tmpdir(), 'OneDrive - Example', 'out.txt'), {}), 'OneDrive')
  assert.equal(syncedBy(join(tmpdir(), 'Dropbox (Personal)', 'out.txt'), {}), 'Dropbox')
  assert.equal(syncedBy(join(tmpdir(), 'Google Drive', 'out.txt'), {}), 'Google Drive')
  assert.equal(syncedBy(join(tmpdir(), 'My Drive', 'Private', 'out.txt'), {}), 'Google Drive')
  assert.equal(syncedBy(join(tmpdir(), 'Private', 'out.txt'), { OneDrive: root }), null)
  assert.equal(syncedBy(join(tmpdir(), 'onedrivenot', 'out.txt'), {}), null)
  assert.equal(syncedBy(join(tmpdir(), 'dropboxes', 'out.txt'), {}), null)
})

test('a list or out file already there must be a plain file: never a link or a folder; the whole real path counts', () => {
  const link = join(tmpdir(), 'out-link.txt')
  const linkStat = (p) => (p === link ? { isFile: () => false } : undefined)
  assert.match(pathProblem(link, 'out', REPO, (d) => d, () => false, linkStat), /--out is not a plain file/)
  const dir = mkdtempSync(join(tmpdir(), 'p27-plain-'))
  try {
    mkdirSync(join(dir, 'people.txt'))
    assert.match(pathProblem(join(dir, 'people.txt'), 'list'), /--list is not a plain file/)
    writeFileSync(join(dir, 'out.txt'), '')
    assert.equal(pathProblem(join(dir, 'out.txt'), 'out'), null)
  } finally {
    rmSync(dir, { recursive: true })
  }
  // A file that is there is resolved whole, so a short name or junction anywhere in it is followed.
  const there = join(tmpdir(), 'here.txt')
  assert.equal(realPath(there, (p) => (p === there ? join(REPO, 'here.txt') : p), () => ({ isFile: () => true })), join(REPO, 'here.txt'))
})
