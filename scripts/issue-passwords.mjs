// Phase 27 (docs/handoffs/phase-27.md section 17): gives everyone on Karlos's private list a first-time ("temporary")
// password before the release. Karlos runs it himself; it is never run against live by anyone else. Each person signs
// in with their work email and that password, then chooses their own (and a PIN if they like).
//
// The list is a plain text file outside the repo, one `login,work email` per line, `#` for comments. The passwords are
// appended to the --out file, also outside the repo, one `login, work email, temporary password, expires` line each.
// Nothing else keeps them: the terminal shows only counts and logins, never a password or an email. Delete each line
// from the out file once you have passed it on.
//
// Put the pepper in this shell's environment from your saved copy, so it never lands in the shell history:
//   PowerShell:  $env:PIN_PEPPER = (Get-Content '<path to your saved copy>' -Raw).Trim()
//   Git Bash:    read -rs PIN_PEPPER && export PIN_PEPPER      (then paste it; nothing is shown)
// Then, with the SHA-256 that `supabase secrets list` shows for PIN_PEPPER on the project you mean:
//   node --env-file=.env.local scripts/issue-passwords.mjs --project <project ref> --pepper-sha256 <digest> --list <list file> --out <out file> --dry-run
//   node --env-file=.env.local scripts/issue-passwords.mjs --project <project ref> --pepper-sha256 <digest> --list <list file> --out <out file>
// Afterwards clear the pepper: `Remove-Item Env:PIN_PEPPER` (PowerShell) or `unset PIN_PEPPER`.
//
// It refuses and changes nothing unless the project matches VITE_SUPABASE_URL (`local` for the local stack), the
// SHA-256 of the pepper (trimmed) is the digest you pass, the list and out file are outside every git repository (no
// `.git` in any folder above them, after links are followed), and every line
// names an active login that isn't the admin, once, with a work email. Anyone who already has their own password or a
// first-time one still in date is skipped, so running it again after adding a line only touches the new person.
// `--reissue <login>` (once per person) replaces that person's password on purpose: their sessions end, their PIN stays.
// `--dry-run` shows what it would do and changes nothing.
//
// The password and its stored secret are made exactly as manage-staff makes them (_shared/password.ts, _shared/guard.ts),
// so SUPABASE_SERVICE_ROLE_KEY must be the same key the Edge Functions see (it keys the work email's wrong-try count).
// The out file is plain text and only as private as the folder you pick: on Windows nothing about the file itself
// keeps other programs or accounts from reading it, and a OneDrive, Dropbox or Google Drive folder copies it to the cloud
// (the script warns). A list or out file that is already there must be a plain file, not a link or a folder.
// Check for the pure parts: `node --test scripts/issue-passwords.test.mjs`.

import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { appendFileSync, closeSync, constants, existsSync, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { keyedHash, readPepper, readWorkEmail } from '../supabase/functions/_shared/guard.ts'
import { emailKey, newTempPassword, passwordSecret } from '../supabase/functions/_shared/password.ts'

/** The repo this script lives in: the list and the out file must be outside it. */
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** Same as the staff_login_format check in the database. */
const LOGIN = /^[a-z][a-z0-9]{0,23}$/

/** The value after --name in argv, or undefined. */
export const arg = (argv, name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined)

/** Every value given after --name (it may be given more than once). */
export const args = (argv, name) => argv.flatMap((a, i) => (a === `--${name}` && argv[i + 1] !== undefined ? [argv[i + 1]] : []))

/** The project a Supabase URL points at: `local` for the local stack, else the first part of the host. */
export function projectFor(url) {
  const host = new URL(url).hostname
  return host === '127.0.0.1' || host === 'localhost' ? 'local' : host.split('.')[0]
}

/** What lstat says about a path (a link itself, not where it leads), or undefined when nothing is there. */
const lstatOf = (path) => lstatSync(path, { throwIfNoEntry: false })

/**
 * A file's real path (links and short names followed): the whole path when something is there, else its folder's real
 * path and its name (it may not exist yet).
 */
export const realPath = (path, real = realpathSync.native, stat = lstatOf) => {
  const full = resolve(path)
  return stat(full) ? real(full) : join(real(dirname(full)), basename(full))
}

/** The nearest folder above a path that has a `.git` entry (a folder, or a worktree's file), or null. */
export function gitAbove(path, has = existsSync) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (has(join(dir, '.git'))) return dir
    if (dirname(dir) === dir) return null
  }
}

/** Whether `path` is `folder` or somewhere under it (case ignored, as on Windows). */
const inside = (folder, path) => {
  const rel = relative(folder.toLowerCase(), path.toLowerCase())
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** Folder names a cloud sync app uses, with the app's name. */
const SYNC_FOLDERS = [
  [/^onedrive\b/i, 'OneDrive'],
  [/^dropbox\b/i, 'Dropbox'],
  [/^(google drive|my drive)$/i, 'Google Drive'],
]

/**
 * The cloud sync app whose folder a path is in (it copies the file to the cloud), or null: under a OneDrive folder
 * Windows names, or any folder called OneDrive, Dropbox, Google Drive or My Drive.
 */
export function syncedBy(path, env = process.env) {
  if ([env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].some((root) => root && inside(root, path))) return 'OneDrive'
  const parts = path.split(/[\\/]/)
  return SYNC_FOLDERS.find(([name]) => parts.some((part) => name.test(part)))?.[1] ?? null
}

/**
 * Why this path can't be used, or null: missing, its folder missing, something there that isn't a plain file (a link,
 * a folder, a device), or inside the project or any other git repository (where git could pick it up), compared after
 * links are followed. `real`, `has` and `stat` are for the tests.
 */
export function pathProblem(path, flag, repo = REPO, real = realpathSync.native, has = existsSync, stat = lstatOf) {
  if (!path) return `Give --${flag} <path>, a file outside the project folder.`
  const there = stat(resolve(path))
  if (there && !there.isFile()) return `--${flag} is not a plain file (it is a link, a folder or something else). Give a plain file.`
  let full
  try {
    full = realPath(path, real, stat)
  } catch {
    return `--${flag}'s folder doesn't exist. Make it first, outside the project folder.`
  }
  if (inside(real(repo), full)) return `--${flag} is inside the project folder. Keep it outside, with your private files.`
  if (gitAbove(full, has)) return `--${flag} is inside a git repository, where it could be committed. Keep it in a folder git doesn't track.`
  return null
}

/**
 * Opens the out file once (append, create, never through a link, mode 0600) and checks that very file: a plain file
 * of this account that group and others can't read. Returns the descriptor; every later write goes through it, so
 * nothing can swap the path in between. Throws, having written nothing, when the file is not safe. Where there is no
 * O_NOFOLLOW, uid or Unix mode (Windows) those parts are skipped; pathProblem's checks still apply.
 */
export function openOut(path, flag = 'out') {
  const no = (why) => new Error(`--${flag} can't be used: ${why} Nothing was changed.`)
  let fd
  try {
    fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0), 0o600)
  } catch (e) {
    throw no(e?.code === 'ELOOP' ? 'it is a link.' : `it can't be opened (${e?.code ?? 'unknown'}).`)
  }
  try {
    const st = fstatSync(fd)
    if (!st.isFile()) throw no('it is not a plain file.')
    if (process.getuid && st.uid !== process.getuid()) throw no('it belongs to another account.')
    if (process.platform !== 'win32' && st.mode & 0o077) throw no('group or others can read it. Run chmod 600 on it.')
  } catch (e) {
    closeSync(fd)
    throw e
  }
  return fd
}

/** Why the arguments can't be used, or null. Nothing is read or changed before these all pass. */
export function argsProblem(argv, env, repo = REPO) {
  if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.'
  const target = projectFor(env.VITE_SUPABASE_URL)
  if (arg(argv, 'project') !== target) return `This gives out first-time passwords. Run it with --project ${target} if that is the project you mean (VITE_SUPABASE_URL points at it).`
  const pepper = readPepper(env.PIN_PEPPER, 'issue-passwords')
  if (!pepper) return 'Put PIN_PEPPER in this shell from your saved copy (see the top of this script).'
  const digest = arg(argv, 'pepper-sha256')?.trim().toLowerCase()
  if (!digest || !/^[0-9a-f]{64}$/.test(digest)) return 'Give --pepper-sha256 <digest>: the SHA-256 `supabase secrets list` shows for PIN_PEPPER.'
  if (createHash('sha256').update(pepper).digest('hex') !== digest) {
    return "PIN_PEPPER doesn't match the digest Supabase holds. Nothing was changed: check your saved copy (no spaces or newline)."
  }
  return pathProblem(arg(argv, 'list'), 'list', repo) ?? pathProblem(arg(argv, 'out'), 'out', repo)
}

/**
 * The list's people ({ login, email }, the email clean), or { problems } naming each bad line by number (never its
 * email). A login or an email twice is a problem: one person, one line.
 */
export function parseList(text) {
  const people = []
  const problems = []
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return
    const [login, email, ...rest] = line.split(',').map((part) => part.trim())
    if (rest.length || !LOGIN.test(login ?? '')) return problems.push(`Line ${i + 1}: needs a login, a comma, then their work email.`)
    const clean = readWorkEmail(email)
    if (!clean) return problems.push(`Line ${i + 1} (${login}): that isn't a work email.`)
    if (people.some((p) => p.login === login)) return problems.push(`Line ${i + 1} (${login}): this login is on the list twice.`)
    if (people.some((p) => p.email === clean)) return problems.push(`Line ${i + 1} (${login}): this email is on the list twice.`)
    people.push({ login, email: clean })
  })
  return problems.length ? { problems } : { people }
}

/**
 * What to do for one person: `staff` is their staff row ({ role, active }) or undefined, `state` their password state
 * from password_states() ('own', 'temporary', 'expired' or 'none'). Returns { act: 'refuse' | 'skip' | 'issue', why,
 * reissue }. A refusal stops the whole run before anything changes; a skip leaves that person as they are.
 */
export function decide(person, staff, state, reissue) {
  if (!staff) return { act: 'refuse', why: 'no login by that name' }
  if (staff.role === 'admin') return { act: 'refuse', why: 'the admin login has no password; it signs in by PIN' }
  if (!staff.active) return { act: 'refuse', why: 'this login is turned off' }
  if (reissue) return { act: 'issue', why: 'replacing their password (--reissue)', reissue: true }
  if (state === 'own') return { act: 'skip', why: 'has their own password' }
  if (state === 'temporary') return { act: 'skip', why: 'has a first-time password still in date' }
  return { act: 'issue', why: state === 'expired' ? 'their first-time password ran out' : 'new', reissue: false }
}

/** "Sun 6 Dec 2026 3:00 pm", yard time, with no commas (the out file is comma separated). */
export const expiryWords = (iso) =>
  new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    .format(new Date(iso))
    .replace(/,/g, '')

/** One line of the out file. */
export const outLine = (person, password, expiresAt) => `${person.login}, ${person.email}, ${password}, ${expiryWords(expiresAt)}\n`

const fail = (words) => {
  console.error(words)
  process.exit(1)
}

async function main() {
  const { argv, env } = process
  const problem = argsProblem(argv, env)
  if (problem) fail(problem)
  const pepper = readPepper(env.PIN_PEPPER, 'issue-passwords')
  const dryRun = argv.includes('--dry-run')
  const listed = parseList(readFileSync(arg(argv, 'list'), 'utf8'))
  if (listed.problems) fail(`${listed.problems.join('\n')}\nNothing was changed.`)
  const { people } = listed
  const reissue = new Set(args(argv, 'reissue'))
  const unlisted = [...reissue].filter((login) => !people.some((p) => p.login === login))
  if (unlisted.length) fail(`--reissue names someone not on the list: ${unlisted.join(', ')}. Nothing was changed.`)

  const db = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: staff, error: staffError } = await db.from('staff').select('id, login, role, active')
  if (staffError) fail(`Could not read the staff list: ${staffError.message}`)
  const { data: states, error: stateError } = await db.rpc('password_states')
  if (stateError) fail(`Could not read who has a password: ${stateError.message}`)

  const plan = people.map((person) => {
    const row = staff.find((s) => s.login === person.login)
    const state = states.find((s) => s.login === person.login)?.state ?? 'none'
    return { person, row, ...decide(person, row, state, reissue.has(person.login)) }
  })
  const refused = plan.filter((p) => p.act === 'refuse')
  if (refused.length) fail(`${refused.map((p) => `${p.person.login}: ${p.why}`).join('\n')}\nNothing was changed.`)
  for (const p of plan) console.log(`${p.act === 'issue' ? (dryRun ? 'would issue' : 'issuing') : 'skip'} ${p.person.login}: ${p.why}`)
  const todo = plan.filter((p) => p.act === 'issue')
  if (dryRun) return console.log(`Dry run: ${todo.length} to issue, ${plan.length - todo.length} to skip. Nothing was changed.`)

  const synced = syncedBy(realPath(arg(argv, 'out')))
  if (synced) console.warn(`Warning: the out file is in a ${synced} folder, so the passwords are copied to the cloud. A folder ${synced} does not sync is safer.`)
  // The out file must take a line before any password is made, or a made password would have nowhere to go. The mode
  // keeps it to this account on Linux and macOS only; on Windows it does nothing.
  const outFd = openOut(arg(argv, 'out'))
  let issued = 0
  const failed = []
  for (const { person, row, reissue: again } of todo) {
    const password = newTempPassword()
    const { data: expiresAt, error } = await db.rpc('issue_temp_password', {
      p_staff: row.id,
      p_email: person.email,
      p_email_hash: await keyedHash(emailKey(person.email), env.SUPABASE_SERVICE_ROLE_KEY),
      p_secret: await passwordSecret(password, pepper),
      p_reissue: again,
    })
    if (error) {
      failed.push(person.login)
      console.error(`not issued ${person.login}: ${error.message}`)
      continue
    }
    try {
      appendFileSync(outFd, outLine(person, password, expiresAt))
      issued++
      console.log(`issued ${person.login}`)
    } catch (e) {
      // The database has it but nobody can read it: say so, so it is reissued rather than lost track of.
      failed.push(person.login)
      console.error(`issued ${person.login} but couldn't write it to the out file (${e instanceof Error ? e.code ?? e.message : 'unknown'}). Run again with --reissue ${person.login}.`)
    }
  }
  closeSync(outFd)
  console.log(`${issued} issued, ${plan.length - todo.length} skipped, ${failed.length} not done${failed.length ? ` (${failed.join(', ')})` : ''}.`)
  if (failed.length) process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main().catch((e) => fail(e instanceof Error ? e.message : 'Something went wrong.'))
}
