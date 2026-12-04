// LOCAL STACK ONLY, never live. Proves Phase 27's password sign-in end to end through the real Edge Functions
// (pin-sign-in and manage-staff) and scripts/issue-passwords.mjs, against throwaway logins it makes and removes:
//   - work email and password, wrong and right; an unknown email gets the same reply as a wrong password;
//   - a first-time password never opens a session; the first-time step with and without a PIN; 5 wrong tries void it;
//   - Change password keeps this session and ends the others; Set a PIN with the password;
//   - Reset PIN (clear_pin) is refused for someone with no password of their own;
//   - Unlock sign-in lets a work email whose wrong-try budget is spent sign in again, changing no password;
//   - the password rules (8 characters, the SecLists common-password list, the demo password) at the first-time step
//     and in Change password, checked before anything is spent; an uncommon 8-character password is taken;
//   - the first round as on live: the admin sets a general manager's and a manager's work email and makes each a
//     temporary password, which opens the first-time step;
//   - Make temporary password and Reset password, with the rank, self and admin refusals; Reset password also removes
//     the PIN; a second Make temporary password over a live one is refused (offering a replace) until a replace is
//     asked for, which stops the old one; Add person with a work email;
//   - Remove my PIN: refused with a wrong password, then the PIN stops and the password still signs in;
//   - whose password and which session come from the token (a forged staffId in the body is ignored);
//   - an ended session is refused;
//   - issue-passwords.mjs: issues, the password signs in through pin-sign-in, a second run skips, --reissue replaces,
//     and it refuses a turned-off login, the admin and a path inside the repo; its email hash is the functions' one.
// Needs, from the repo root, with a scratch env file outside the repo holding a
// made-up PIN_PEPPER (32+ characters) and Turnstile's published always-pass test secret as TURNSTILE_SECRET_KEY:
//   supabase start
//   supabase functions serve --env-file <scratch file>
//   node --env-file=<the same scratch file> scripts/check-password-sign-in.mjs
// It reads the local URL and keys from `supabase status`, refuses anything that isn't 127.0.0.1 or localhost, prints
// pass or fail only (never a password, PIN, key or email), and removes everything it made at the end.
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { isWeakPin, keyedHash, pinMark, pinPassword } from '../supabase/functions/_shared/guard.ts'
import { emailKey, passwordSecret } from '../supabase/functions/_shared/password.ts'

const status = spawnSync(process.env.SUPABASE_BIN ?? 'supabase', ['status', '-o', 'env'], { encoding: 'utf8' })
if (status.status !== 0) {
  console.error('Could not read `supabase status`. Is the local stack running?')
  process.exit(1)
}
const env = Object.fromEntries(
  status.stdout.split('\n').map((l) => /^([A-Z_]+)="?(.*?)"?\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
)
const url = env.API_URL ?? ''
const host = (() => {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
})()
if (!['127.0.0.1', 'localhost'].includes(host) || !env.SERVICE_ROLE_KEY || !env.ANON_KEY) {
  console.error('Refusing: this proof runs only against the local stack (127.0.0.1 or localhost).')
  process.exit(1)
}
const pepper = process.env.PIN_PEPPER?.trim() ?? ''
if (pepper.length < 32) {
  console.error('Run it with node --env-file=<the scratch file the functions are served with> (its made-up PIN_PEPPER).')
  process.exit(1)
}
const anonKey = env.ANON_KEY
const serviceKey = env.SERVICE_ROLE_KEY

const DB = 'supabase_db_groomers-bay'
/** Runs SQL as the local superuser. */
function psql(text) {
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At', '-F', '|'], { input: text, encoding: 'utf8' })
  if (r.status !== 0) throw new Error((r.stderr || 'psql failed').split('\n')[0])
  return r.stdout.trim()
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, noSession)
const ROBOT = 'XXXX.DUMMY.TOKEN.XXXX'
let nextIp = randomInt(1, 60)
const freshIp = () => `198.51.100.${nextIp++ % 250}`

/** One call to an Edge Function, from a fresh public address. */
async function call(fn, body, token = anonKey) {
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${token}`, 'cf-connecting-ip': freshIp() },
    body: JSON.stringify(body),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}
const signIn = (email, password) => call('pin-sign-in', { email, password, captchaToken: ROBOT })
const firstStep = (email, password, newPassword, newPin) => call('pin-sign-in', { email, password, newPassword, newPin, captchaToken: ROBOT })
const pinIn = (pin) => call('pin-sign-in', { pin, captchaToken: ROBOT })
const staffCall = (token, body) => call('manage-staff', { captchaToken: ROBOT, ...body }, token)

/** A sign-in reply's one-time link swapped for a session's access token, or null. */
async function session(reply) {
  const tokenHash = reply.json?.token_hash
  if (reply.status !== 200 || !tokenHash) return null
  const { data, error } = await createClient(url, anonKey, noSession).auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
  return error ? null : (data.session?.access_token ?? null)
}
/** Whether the database still takes this access token (private.session_live, through my_sign_in_ways). */
async function live(access) {
  const c = createClient(url, anonKey, { ...noSession, global: { headers: { Authorization: `Bearer ${access}` } } })
  const { error } = await c.rpc('my_sign_in_ways')
  return !error
}

let passed = 0
let failed = 0
function check(ok, label, detail = '') {
  if (ok) passed += 1
  else failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail && !ok ? ` (${detail})` : ''}`)
}
const same = (a, b) => a.status === b.status && JSON.stringify(a.json) === JSON.stringify(b.json)
const shape = (r) => `HTTP ${r.status} ${r.json?.code ?? ''}`.trim()

const tag = Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[randomInt(0, 26)]).join('')
const started = psql('select now()')
const made = []
const pins = []
function goodPin() {
  for (;;) {
    const pin = String(randomInt(0, 10 ** 8)).padStart(8, '0')
    if (!isWeakPin(pin) && !pins.includes(pin)) {
      pins.push(pin)
      return pin
    }
  }
}
const newPassword = () => `tide-${randomBytes(9).toString('base64url')}`
const RANK = { groomer: 0, sales: 1, manager: 2, gm: 3, admin: 4 }

/** A login (its staff row, a work email unless noEmail, and a PIN if asked), as the PIN functions would leave it. */
async function makeLogin(name, role, { pin = false, noEmail = false, active = true } = {}) {
  const login = `${name.toLowerCase()}${tag}`
  const thePin = pin ? goodPin() : null
  const { data, error } = await admin.auth.admin.createUser({
    email: `${login}@groomersbay.test`,
    email_confirm: true,
    ...(thePin ? { password: await pinPassword(thePin, pepper), app_metadata: pinMark(thePin) } : {}),
  })
  if (error || !data.user) throw new Error(`could not make ${name} (${error?.code ?? 'no user'})`)
  made.push(data.user.id)
  const email = noEmail ? null : `${login}@example.com`
  psql(`insert into public.staff (id, login, name, role, rank, active) values ('${data.user.id}', '${login}', '${name} ${tag}', '${role}', ${RANK[role]}, ${active});
        ${email ? `insert into public.staff_emails (staff_id, work_email) values ('${data.user.id}', '${email}');` : ''}`)
  return { id: data.user.id, login, name, email, pin: thePin }
}
/** A first-time password from the service role, as issue-passwords.mjs gives one. */
async function issue(person, reissue = false) {
  const password = `feijoa${String(randomInt(0, 10000)).padStart(4, '0')}`
  const { error } = await admin.rpc('issue_temp_password', {
    p_staff: person.id,
    p_email: person.email,
    p_email_hash: await keyedHash(emailKey(person.email), serviceKey),
    p_secret: await passwordSecret(password, pepper),
    p_reissue: reissue,
  })
  if (error) throw new Error(`issue for ${person.name} (${error.code})`)
  return password
}
/** Takes a person through the first-time step; returns their own password and an access token. */
async function setUp(person, pin = null) {
  const own = newPassword()
  const access = await session(await firstStep(person.email, await issue(person), own, pin))
  if (!access) throw new Error(`first-time step for ${person.name}`)
  return { own, access }
}

const scratch = join(tmpdir(), `issue-passwords-${tag}`)
try {
  const kay = await makeLogin('Kay', 'admin', { pin: true, noEmail: true })
  const gina = await makeLogin('Gina', 'gm')
  const mia = await makeLogin('Mia', 'manager')
  const rosa = await makeLogin('Rosa', 'groomer')
  const sid = await makeLogin('Sid', 'sales')
  const nell = await makeLogin('Nell', 'groomer')
  const pia = await makeLogin('Pia', 'groomer', { pin: true })

  // A first-time password: never a session, and only the first-time step.
  const ginaTemp = await issue(gina)
  const first = await signIn(gina.email, ginaTemp)
  check(first.status === 200 && first.json?.first_time === true && !first.json?.token_hash, 'a first-time password gives the first-time step and never a session')
  const wrong = await signIn(gina.email, 'not-the-password-1')
  check(wrong.status === 400 && wrong.json?.code === 'invalid_credentials', 'a wrong password is refused', shape(wrong))
  const unknown = await signIn(`nobody${tag}@example.com`, 'not-the-password-1')
  check(same(unknown, wrong), 'an unknown email gets exactly the reply a wrong password gets', `${shape(unknown)} vs ${shape(wrong)}`)

  // The password rules are checked before anything is spent: the first-time password still works afterwards.
  const weak = await Promise.all(['seven-c', 'password123', 'sunshine', 'demo-password'].map((p) => firstStep(gina.email, ginaTemp, p, null)))
  check(weak.every((r) => r.status === 400 && r.json?.code === 'weak_password') && /at least 8 characters/.test(weak[0].json?.message ?? '') && weak.slice(1).every((r) => /common/.test(r.json?.message ?? '')),
    'the first-time step refuses 7 characters, common passwords (one of 8 characters from the list) and the demo password', weak.map(shape).join(', '))
  check((await signIn(gina.email, ginaTemp)).json?.first_time === true, 'a refused new password leaves the first-time password working')

  // The first-time step, without a PIN (Gina) and with one (Rosa).
  const ginaOwn = newPassword()
  const ginaA = await session(await firstStep(gina.email, ginaTemp, ginaOwn, null))
  check(!!ginaA, 'the first-time step without a PIN signs them in')
  check((await signIn(gina.email, ginaTemp)).json?.code === 'invalid_credentials', 'the first-time password is used up after the step')
  const rosaPin = goodPin()
  const rosaSet = await setUp(rosa, rosaPin)
  check(!!(await session(await pinIn(rosaPin))), 'the first-time step with a PIN: the PIN then signs in')
  const right = await signIn(gina.email, ginaOwn)
  const ginaB = await session(right)
  check(!!ginaB, 'their own password signs in (a session)')

  // 5 wrong tries void a first-time password, with the same reply throughout.
  const nellTemp = await issue(nell)
  const tries = []
  for (let i = 0; i < 5; i++) tries.push(await signIn(nell.email, `wrong-guess-${i}x`))
  const after = await signIn(nell.email, nellTemp)
  check(tries.every((t) => same(t, wrong)) && same(after, wrong), 'after 5 wrong tries the first-time password is gone, with the uniform reply', shape(after))

  // Change password keeps this session and ends the others.
  const ginaNew = newPassword()
  const changed = await staffCall(ginaA, { action: 'change_password', oldPassword: ginaOwn, newPassword: ginaNew })
  check(changed.status === 200, 'Change password with the password now', `HTTP ${changed.status}`)
  check((await live(ginaA)) && !(await live(ginaB)), 'Change password keeps this session and ends the other one')
  check(same(await signIn(gina.email, ginaOwn), wrong) && !!(await session(await signIn(gina.email, ginaNew))), 'the old password stops, the new one signs in')
  const badChange = await staffCall(ginaA, { action: 'change_password', oldPassword: 'not-mine-at-all', newPassword: newPassword() })
  check(badChange.status === 400 && /didn't match/.test(badChange.json?.error ?? ''), 'Change password with a wrong password now is refused')
  const shortChange = await staffCall(ginaA, { action: 'change_password', oldPassword: ginaNew, newPassword: 'seven-c' })
  check(shortChange.status === 400 && /at least 8 characters/.test(shortChange.json?.error ?? '') && !!(await session(await signIn(gina.email, ginaNew))),
    'Change password refuses a new password under 8 characters and keeps the old one')
  const commonChange = await staffCall(ginaA, { action: 'change_password', oldPassword: ginaNew, newPassword: 'Sunshine' })
  check(commonChange.status === 400 && /too common/.test(commonChange.json?.error ?? ''), 'Change password refuses a listed common password of 8 characters, in any case')
  const eight = `z${randomBytes(6).toString('base64url').slice(0, 7)}`
  const eightChange = await staffCall(ginaA, { action: 'change_password', oldPassword: ginaNew, newPassword: eight })
  check(eightChange.status === 200 && !!(await session(await signIn(gina.email, eight))), 'Change password takes an uncommon password of exactly 8 characters', `HTTP ${eightChange.status}`)
  const back = await staffCall(ginaA, { action: 'change_password', oldPassword: eight, newPassword: ginaNew })
  check(back.status === 200, 'and back again', `HTTP ${back.status}`)

  // Set a PIN with the password.
  const ginaPin = goodPin()
  const badPin = await staffCall(ginaA, { action: 'change_pin', password: 'not-mine-at-all', newPin: ginaPin })
  check(badPin.status === 400 && /didn't match/.test(badPin.json?.error ?? ''), 'Set a PIN with a wrong password is refused')
  const pinSet = await staffCall(ginaA, { action: 'change_pin', password: ginaNew, newPin: ginaPin })
  const ginaC = await session(pinSet)
  check(!!ginaC && !!(await session(await pinIn(ginaPin))), 'Set a PIN with the password: it signs in, and this device has a fresh session')

  // The person comes from the token: a staffId in the body is ignored.
  const forged = await staffCall(rosaSet.access, { action: 'change_password', staffId: gina.id, oldPassword: ginaNew, newPassword: newPassword() })
  check(forged.status === 400 && !!(await session(await signIn(gina.email, ginaNew))), "a forged staffId can't change someone else's password", `HTTP ${forged.status}`)
  const forgedPin = await staffCall(rosaSet.access, { action: 'change_pin', staffId: gina.id, password: ginaNew, newPin: goodPin() })
  check(forgedPin.status === 400 && !!(await session(await pinIn(ginaPin))), "a forged staffId can't set someone else's PIN", `HTTP ${forgedPin.status}`)

  // Reset PIN is refused for someone with no password of their own; done for someone with one.
  const miaSet = await setUp(mia)
  const noPw = await staffCall(miaSet.access, { action: 'clear_pin', staffId: pia.id })
  check(noPw.status === 400 && /no password yet/.test(noPw.json?.error ?? '') && !!(await session(await pinIn(pia.pin))), 'Reset PIN is refused for someone with no password of their own (their PIN still works)')
  const cleared = await staffCall(miaSet.access, { action: 'clear_pin', staffId: rosa.id })
  check(cleared.status === 200 && same(await pinIn(rosaPin), wrong) && !!(await session(await signIn(rosa.email, rosaSet.own))),
    'Reset PIN: the PIN stops, the password still signs in')

  // Unlock sign-in: a work email whose hourly budget is spent is refused even the right password, until a manager unlocks it.
  const rosaKey = await keyedHash(emailKey(rosa.email), serviceKey)
  psql(`insert into private.pin_tries (ip_hash, account_key, trusted) select 'unlock-check', '${rosaKey}', false from generate_series(1, 30)`)
  const locked = await session(await signIn(rosa.email, rosaSet.own))
  const unlocked = await staffCall(miaSet.access, { action: 'unlock_sign_in', staffId: rosa.id })
  check(!locked && unlocked.status === 200 && !!(await session(await signIn(rosa.email, rosaSet.own)))
      && psql(`select count(*) from private.pin_tries where ip_hash = 'unlock-check' and account_key is null`) === '30',
    'Unlock sign-in: a locked work email signs in again with the same password; the tries stay for the address limit', `HTTP ${unlocked.status}`)

  // Make temporary password and Reset password, as a manager.
  const sidPin = goodPin()
  const sidSet = await setUp(sid, sidPin)
  const sidOther = await session(await signIn(sid.email, sidSet.own))
  const made1 = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: nell.id, kind: 'new' })
  check(made1.status === 200 && (await signIn(nell.email, made1.json?.temporaryPassword ?? '')).json?.first_time === true, 'Make temporary password for someone not set up: it opens the first-time step')
  const overLive = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: nell.id, kind: 'new' })
  check(overLive.status === 400 && overLive.json?.canReplace === true && /already has a temporary password\. It lasts until /.test(overLive.json?.error ?? '') &&
    (await signIn(nell.email, made1.json?.temporaryPassword ?? '')).json?.first_time === true,
    'a second Make temporary password over a live one is refused, offers a replace, and the live one still works', shape(overLive))
  const replaced = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: nell.id, kind: 'replace' })
  check(replaced.status === 200 && same(await signIn(nell.email, made1.json?.temporaryPassword ?? ''), wrong) &&
    (await signIn(nell.email, replaced.json?.temporaryPassword ?? '')).json?.first_time === true,
    'Make a new temporary password (replace): the old one stops, the new one opens the first-time step', shape(replaced))
  const notMade = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: sid.id, kind: 'new' })
  check(notMade.status === 400 && /has set their own password/.test(notMade.json?.error ?? '') && !!(await session(await signIn(sid.email, sidSet.own))),
    "Make temporary password never replaces someone's own password")
  const reset = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: sid.id, kind: 'reset' })
  check(reset.status === 200 && (await signIn(sid.email, reset.json?.temporaryPassword ?? '')).json?.first_time === true, 'Reset password gives a first-time password that opens the first-time step')
  check(same(await signIn(sid.email, sidSet.own), wrong), 'Reset password: their old password stops working')
  check(same(await pinIn(sidPin), wrong), 'Reset password also removes their PIN')
  check(!(await live(sidSet.access)) && !(await live(sidOther)), 'Reset password ends all their sessions')
  const ended = await staffCall(sidSet.access, { action: 'change_password', oldPassword: sidSet.own, newPassword: newPassword() })
  check(ended.status !== 200, 'an ended session is refused by manage-staff', `HTTP ${ended.status}`)
  const again = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: sid.id, kind: 'reset' })
  check(again.status === 400 && /no password of their own to reset/.test(again.json?.error ?? ''), 'Reset password on someone with no password of their own is refused')
  const rank = await staffCall(miaSet.access, { action: 'make_temp_password', staffId: gina.id, kind: 'reset' })
  check(rank.status === 400 && !!(await session(await signIn(gina.email, ginaNew))), "a manager can't reset a general manager's password", `HTTP ${rank.status}`)
  // Reset PIN ended Rosa's sessions, so she signs in again first.
  const rosaNow = await session(await signIn(rosa.email, rosaSet.own))
  const groomer = await staffCall(rosaNow, { action: 'make_temp_password', staffId: nell.id, kind: 'new' })
  check(groomer.status === 400 && groomer.json?.error === 'You are not allowed to do that.', "a groomer can't make a temporary password", groomer.json?.error)
  const onAdmin = await staffCall(ginaC, { action: 'make_temp_password', staffId: kay.id, kind: 'reset' })
  check(onAdmin.status === 400 && onAdmin.json?.error === 'This login is managed by KP Enterprise.', 'nobody can reset the admin')
  const self = await staffCall(ginaC, { action: 'make_temp_password', staffId: gina.id, kind: 'reset' })
  check(self.status === 400 && self.json?.error === 'Use Change password on your Profile.', 'nobody resets their own password from the Staff page')

  // The first round as on live: the admin (PIN sign-in) sets a general manager's and a manager's work email, as the
  // Staff page does, and makes each a temporary password, which opens the first-time step.
  const kayIn = await session(await pinIn(kay.pin))
  const asKay = createClient(url, anonKey, { ...noSession, global: { headers: { Authorization: `Bearer ${kayIn}` } } })
  for (const [name, role] of [['Gwen', 'gm'], ['Max', 'manager']]) {
    const person = await makeLogin(name, role, { noEmail: true })
    const email = `${person.login}@example.com`
    const set = await asKay.rpc('set_work_email', { p_staff: person.id, p_email: email })
    const temp = await staffCall(kayIn, { action: 'make_temp_password', staffId: person.id, kind: 'new' })
    const opened = temp.status === 200 ? await signIn(email, temp.json?.temporaryPassword) : null
    check(!!kayIn && !set.error && temp.status === 200 && opened?.json?.first_time === true,
      `the admin sets a ${role === 'gm' ? 'general manager' : 'manager'}'s work email and makes a temporary password that opens the first-time step`,
      set.error?.code ?? `HTTP ${temp.status}`)
  }

  // Add person with a work email.
  const noEmail = await staffCall(ginaC, { action: 'add', name: `Ivo ${tag}`, role: 'sales' })
  check(noEmail.status === 400 && noEmail.json?.error === 'Enter their work email.', 'Add person needs a work email')
  const added = await staffCall(ginaC, { action: 'add', name: `Ivo ${tag}`, role: 'sales', email: `ivo${tag}@example.com` })
  const ivo = psql(`select s.id from public.staff s join public.staff_emails e on e.staff_id = s.id where e.work_email = 'ivo${tag}@example.com'`)
  if (ivo) made.push(ivo)
  check(added.status === 200 && added.json?.added === true && !!ivo, 'Add person with a work email')
  const madeIvo = await staffCall(ginaC, { action: 'make_temp_password', staffId: ivo, kind: 'new' })
  check(madeIvo.status === 200 && (await signIn(`ivo${tag}@example.com`, madeIvo.json?.temporaryPassword ?? '')).json?.first_time === true, 'the added person signs in with a temporary password')

  // Remove my PIN (Gina has a PIN and her own password): a wrong password changes nothing; the right one removes it.
  const badRemove = await staffCall(ginaC, { action: 'remove_my_pin', password: 'not-mine-at-all' })
  check(badRemove.status === 400 && /didn't match/.test(badRemove.json?.error ?? '') && !!(await session(await pinIn(ginaPin))), 'Remove my PIN with a wrong password is refused and the PIN still works')
  const removed = await staffCall(ginaC, { action: 'remove_my_pin', password: ginaNew })
  check(removed.status === 200 && same(await pinIn(ginaPin), wrong) && !!(await session(await signIn(gina.email, ginaNew))), 'Remove my PIN: the PIN stops, the password still signs in', shape(removed))
  const none = await staffCall(ginaC, { action: 'remove_my_pin', password: ginaNew })
  check(none.status === 400 && none.json?.error === 'You have no PIN to remove.', 'Remove my PIN again: they have none', none.json?.error)

  // scripts/issue-passwords.mjs against this stack.
  const uma = await makeLogin('Uma', 'groomer', { noEmail: true })
  const vic = await makeLogin('Vic', 'sales', { noEmail: true })
  const wes = await makeLogin('Wes', 'sales', { noEmail: true, active: false })
  const umaEmail = `${uma.login}@example.com`
  const vicEmail = `${vic.login}@example.com`
  rmSync(scratch, { recursive: true, force: true })
  mkdirSync(scratch, { recursive: true })
  const list = join(scratch, 'list.txt')
  const out = join(scratch, 'out.txt')
  writeFileSync(list, `# made-up people\n${uma.login},${umaEmail}\n${vic.login},${vicEmail}\n`)
  const digest = createHash('sha256').update(pepper).digest('hex')
  const script = (listFile, outFile, ...more) =>
    spawnSync(process.execPath, ['scripts/issue-passwords.mjs', '--project', 'local', '--pepper-sha256', digest, '--list', listFile, '--out', outFile, ...more], {
      encoding: 'utf8',
      env: { ...process.env, VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey },
    })
  const lines = () => (existsSync(out) ? readFileSync(out, 'utf8').trim().split('\n') : [])
  const quiet = (r) => !/@|feijoa|apple|banana|[a-z]+[0-9]{4}\b/.test(`${r.stdout}${r.stderr}`.replace(new RegExp(tag, 'g'), ''))

  const dry = script(list, out, '--dry-run')
  check(dry.status === 0 && !existsSync(out) && /2 to issue/.test(dry.stdout) && quiet(dry), 'issue-passwords --dry-run changes nothing and shows no email or password', dry.stderr.split('\n')[0])
  const run1 = script(list, out)
  const issued = lines()
  check(run1.status === 0 && issued.length === 2 && /2 issued, 0 skipped/.test(run1.stdout) && quiet(run1), 'issue-passwords issues 2 and prints no email or password', run1.stderr.split('\n')[0])
  const passwordOf = (email, rows) => rows.find((l) => l.split(', ')[1] === email)?.split(', ')[2] ?? ''
  const umaFirst = await signIn(umaEmail, passwordOf(umaEmail, issued))
  check(umaFirst.json?.first_time === true && (await signIn(vicEmail, passwordOf(vicEmail, issued))).json?.first_time === true, 'each issued password opens the first-time step through pin-sign-in')
  const umaOwn = newPassword()
  check(!!(await session(await firstStep(umaEmail, passwordOf(umaEmail, issued), umaOwn, null))), 'the first-time step with an issued password signs them in')
  const run2 = script(list, out)
  check(run2.status === 0 && /0 issued, 2 skipped/.test(run2.stdout) && lines().length === 2, 'a second run skips both (own password; first-time one in date)', run2.stdout.split('\n').at(-2))
  // The script's email hash is the functions' one: a wrong try is counted under it, and a reissue clears it.
  await signIn(vicEmail, 'not-the-password-1')
  const vicKey = await keyedHash(emailKey(vicEmail), serviceKey)
  const counted = psql(`select count(*) from private.pin_tries where account_key = '${vicKey}'`)
  const run3 = script(list, out, '--reissue', uma.login, '--reissue', vic.login)
  check(counted !== '0' && psql(`select count(*) from private.pin_tries where account_key = '${vicKey}'`) === '0', "issue-passwords' email hash is the functions' one: a reissue clears the email's wrong tries", `before ${counted}`)
  const reissued = lines().slice(2)
  check(run3.status === 0 && reissued.length === 2 && same(await signIn(umaEmail, umaOwn), wrong) && (await signIn(umaEmail, passwordOf(umaEmail, reissued))).json?.first_time === true,
    '--reissue replaces their password (the old own one stops; the new first-time one works)', run3.stderr.split('\n')[0])
  writeFileSync(list, `${wes.login},${wes.login}@example.com\n`)
  const off = script(list, out)
  check(off.status === 1 && /turned off/.test(off.stderr) && lines().length === 4, 'issue-passwords refuses a turned-off login and changes nothing')
  writeFileSync(list, `${kay.login},${kay.login}@example.com\n`)
  const onKay = script(list, out)
  check(onKay.status === 1 && /admin/.test(onKay.stderr) && lines().length === 4, 'issue-passwords refuses the admin and changes nothing')
  const inRepo = script(list, 'out.txt')
  check(inRepo.status === 1 && /inside the project folder/.test(inRepo.stderr) && !existsSync('out.txt'), 'issue-passwords refuses an out file inside the repo')
  const wrongPepper = spawnSync(process.execPath, ['scripts/issue-passwords.mjs', '--project', 'local', '--pepper-sha256', 'a'.repeat(64), '--list', list, '--out', out], {
    encoding: 'utf8',
    env: { ...process.env, VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey },
  })
  check(wrongPepper.status === 1 && /doesn't match/.test(wrongPepper.stderr), 'issue-passwords refuses a pepper that is not the one Supabase holds')
} catch (e) {
  failed += 1
  console.log(`FAIL: stopped early (${e instanceof Error ? e.message.split('\n')[0] : 'error'})`)
} finally {
  rmSync(scratch, { recursive: true, force: true })
  const list = made.map((x) => `'${x}'`).join(', ') || "''"
  psql(`delete from private.pin_ok where staff_id in (${list});
    delete from public.task_log where staff_id in (${list}) or target_staff_id in (${list});
    delete from public.staff where id in (${list});
    delete from auth.users where id in (${list});
    delete from private.pin_tries where at >= '${started}';`)
  console.log(`Clean-up: ${made.length} test logins removed.`)
}
console.log(`${passed} passed, ${failed} failed.`)
process.exit(failed ? 1 : 0)
