// A scripted check of the live Supabase project, signed in as the real staff:
// sign-in and wrong PINs, PIN-only sign-in (no names readable, the robot check, the rate limits), Forgot PIN (the robot
// check, the limits, a link working once), roles enforced by the database, the one-job lock under two requests at once,
// the Phase 8 groomer rules (the claim race, one job per groomer, Off and Hide moving queued jobs, releasing a job,
// car notes), staff-only reads, staff management rules, push subscriptions, and Realtime (including that a signed-out
// listener gets no car or task data). Ends with RJ's reset, so the board is clean afterwards, and signs every session it
// made out again.
//
// It RESETS THE BOARD (RJ's "Reset demo data": every job, car and job-history row is replaced by the sample data) and
// turns Jean and Charlie off and on, so it refuses to run unless you say so:
//
//   CHECK_LIVE_RESETS_BOARD=yes node --env-file=.env.local scripts/check-live.mjs
//
// Once demo mode is off (private.settings), the reset is refused and so is this check.
//
// Needs VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY (secret, .env.local only).
// Sign-in has a robot check (Turnstile) a script can't pass, so it signs each person in with a one-time
// admin-made link instead of their PIN. It never prints a PIN, a link or a key, and it changes nobody's PIN.
// Needs a second groomer logged in as Charlie: add Charlie (a groomer) on the Staff page first.

import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

if (process.env.CHECK_LIVE_RESETS_BOARD !== 'yes') {
  console.error('check-live.mjs resets the board (every job, car and job-history row goes back to the sample data) and turns Jean and Charlie off and on.')
  console.error('Run it only on a board with sample data, with CHECK_LIVE_RESETS_BOARD=yes set.')
  process.exit(1)
}

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
assert.ok(url && key && serviceKey, 'needs VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.local')

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const staffRows = (await admin.from('staff').select('id, login, name, role, active')).data
const pins = Object.fromEntries(staffRows.filter((s) => s.active).map((s) => [s.name, { email: `${s.login}@groomersbay.test`, id: s.id }]))
if (staffRows.find((s) => s.name === 'Charlie' && s.role === 'groomer')?.active !== true) {
  console.error("Charlie isn't on the board yet. Add Charlie (a groomer) on the Staff page, then run this again.")
  process.exit(1)
}
for (const name of ['RJ', 'Tracy', 'Rosie', 'Martin', 'Tama', 'Kiz', 'Jean', 'Eyad', 'Charlie']) assert.ok(pins[name], `${name} should be an active login`)

// The PIN_PEPPER changeover: logins whose Auth password is still the raw PIN. A bcrypt hash can't show which form it
// holds, so this counts the logins the PIN functions haven't marked (app_metadata.pin_hmac, set with every derived
// password; a person who set their own password through Auth keeps the mark). At 0, LEGACY_RAW_PINS in
// supabase/functions/_shared/guard.ts can go. Separately, it counts upgraded logins whose PIN is under 8 numbers
// (app_metadata.pin_short); SIGN_IN_PIN_MIN can go up to 8 only when that and the raw-PIN count are both 0 (a raw PIN's
// length isn't known). Names only, never a PIN.
{
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) throw new Error(`list logins: ${error.message}`)
  const ids = new Set(staffRows.map((s) => s.id))
  const waiting = data.users.filter((u) => ids.has(u.id) && u.app_metadata?.pin_hmac !== true)
  const names = waiting.map((u) => staffRows.find((s) => s.id === u.id).login).sort()
  console.log(`info ${waiting.length} of ${ids.size} staff logins still have a raw-PIN password${names.length ? `: ${names.join(', ')}` : ''}`)
  const short = data.users.filter((u) => ids.has(u.id) && u.app_metadata?.pin_hmac === true && u.app_metadata?.pin_short === true)
  const shortNames = short.map((u) => staffRows.find((s) => s.id === u.id).login).sort()
  console.log(`info ${short.length} upgraded staff logins still have a PIN under 8 numbers${shortNames.length ? `: ${shortNames.join(', ')}` : ''}`)
}

// Every session this makes, so the end can sign each one out again (scope 'local': that session only, never the
// person's own devices), and so can a failed check (a failed top-level await arrives as an uncaught exception).
const sessions = []
const signOutAll = async () => {
  for (const { db } of sessions) {
    const { error } = await db.auth.signOut({ scope: 'local' })
    if (error) throw new Error(`sign out: ${error.message}`)
  }
}
// `on`, not `once`: one failure can reject more than one promise (a second would crash before the sign-out ends).
let failing = false
process.on('uncaughtException', async (e) => {
  console.error(e)
  if (failing) return
  failing = true
  await signOutAll().catch((err) => console.error(`and could not sign every session out: ${err.message}`))
  process.exit(1)
})
async function as(name) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: pins[name].email })
  if (error) throw new Error(`${name}: no sign-in link: ${error.message}`)
  const db = client()
  const signedIn = await db.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' })
  if (signedIn.error) throw new Error(`${name} could not sign in: ${signedIn.error.message}`)
  sessions.push({ db, token: signedIn.data.session.access_token })
  return db
}
const ok = (label) => console.log(`ok   ${label}`)
async function refused(promise, pattern, label) {
  const { error } = await promise
  assert.ok(error, `${label}: expected the database to refuse`)
  assert.match(error.message, pattern, label)
  ok(label)
}
const rpc = (db, fn, args) => db.rpc(fn, args).then((r) => (r.error ? Promise.reject(new Error(`${fn}: ${r.error.message}`)) : r.data))

// 1. Sign-in
// Without a robot-check token every password sign-in is refused (captcha_failed), right PIN or not.
const wrong = await client().auth.signInWithPassword({ email: pins.Rosie.email, password: 'not-a-pin' })
assert.ok(['invalid_credentials', 'captcha_failed'].includes(wrong.error?.code), `a wrong PIN is refused (got ${wrong.error?.code})`)
ok(`a sign-in without a valid PIN and robot check is refused (${wrong.error?.code})`)
const people = {}
for (const name of Object.keys(pins)) people[name] = await as(name)
ok(`all ${Object.keys(pins).length} active staff sign in`)
const { Rosie, Tama, Eyad, RJ, Charlie } = people

// PIN-only sign-in (Phase 10): no names before sign-in, and the PIN checks are for the Edge Functions only.
assert.ok((await client().rpc('sign_in_list')).error, 'the old sign-in list is gone')
ok('signed out, no list of staff names can be read')
for (const db of [client(), Rosie]) {
  assert.ok((await db.rpc('pin_sign_in', { p_password: 'not-a-pin', p_legacy_pin: 'not-a-pin', p_ip_hash: 'x', p_ip_unknown: false })).error, 'pin_sign_in is service role only')
  assert.ok((await db.rpc('pin_in_use', { p_password: 'not-a-pin', p_pin: 'not-a-pin' })).error, 'pin_in_use is service role only')
  assert.ok((await db.rpc('pin_change_check', { p_staff: pins.Rosie.id, p_old: 'x', p_old_pin: 'x', p_new: 'y', p_new_pin: 'y', p_ip_hash: 'x', p_ip_unknown: false })).error, 'pin_change_check is service role only')
}
ok('signed out and signed in, nobody but the Edge Functions can check a PIN')

// The pin-sign-in function refuses without a real robot-check token (Turnstile can't be passed by a script).
const noRobotCheck = await client().functions.invoke('pin-sign-in', { body: { pin: '12345678' } })
if (noRobotCheck.error?.context?.status === 404) console.log('skip pin-sign-in is not deployed yet')
else {
  for (const captchaToken of [undefined, 'not-a-real-token']) {
    const refusedSignIn = captchaToken ? await client().functions.invoke('pin-sign-in', { body: { pin: '12345678', captchaToken } }) : noRobotCheck
    assert.equal(refusedSignIn.error?.context?.status, 400)
    assert.equal((await refusedSignIn.error.context.json()).code, 'captcha_failed')
  }
  ok('pin-sign-in refuses a sign-in without a real robot-check token')
}
// The caller's address comes from cf-connecting-ip only (_shared/guard.ts). The robot check refuses this script before
// the address is used, so the bucket can't be seen from here.
console.log('todo by hand: a real request reaches the PIN functions with a readable cf-connecting-ip, and a caller-sent cf-connecting-ip does not change the bucket')

// The rate limits, checked in the database with made-up address and email hashes (no real PIN is tried; 'not-a-pin'
// can't match one). The address limits are tried with a different made-up work email each time, so they add no failed
// PIN-only try: 30 of those in an hour (or 150 in a day) close PIN-only sign-in for every real person, so it is never
// tried here (the local check proves it). They add 30 tries on a made-up email; all clear within the hour. The Change
// PIN check below adds 1 failed try to Rosie's own Change PIN count (5 in 15 minutes close it for her), so don't run
// this more than 4 times in 15 minutes; that limit itself is proved in the in-memory database check.
const tryPin = async (ipHash, email = null, emailHash = null, unknown = false) =>
  (await rpc(admin, 'pin_sign_in', { p_password: 'not-a-pin', p_legacy_pin: 'not-a-pin', p_ip_hash: ipHash, p_ip_unknown: unknown, p_email: email, p_email_hash: emailHash }))[0].outcome
const tryFrom = (ipHash, unknown = false) => tryPin(ipHash, `nobody-${crypto.randomUUID()}@example.invalid`, `check-email-${crypto.randomUUID()}`, unknown)
const ipHash = `check-ip-${crypto.randomUUID()}`
for (let i = 0; i < 5; i++) assert.equal(await tryFrom(ipHash), 'wrong')
assert.equal(await tryFrom(ipHash), 'too_many')
assert.equal(await tryPin(ipHash), 'too_many', 'the address limit covers PIN-only tries too')
ok('PIN sign-in: 5 wrong PINs from one address, then "too many tries"')
const unknownHash = `check-unknown-${crypto.randomUUID()}`
for (let i = 0; i < 3; i++) assert.equal(await tryFrom(unknownHash, true), 'wrong')
assert.equal(await tryFrom(unknownHash, true), 'too_many')
ok('callers with no readable address share a stricter bucket: 3 wrong PINs, then "too many tries"')
const nobody = `nobody-${crypto.randomUUID()}@example.invalid`
const emailHash = `check-email-${crypto.randomUUID()}`
const emailIp = `check-ip-${crypto.randomUUID()}`
for (let i = 0; i < 5; i++) assert.equal(await tryPin(emailIp, nobody, emailHash), 'wrong')
assert.equal(await tryPin(emailIp, nobody, emailHash), 'too_many')
assert.equal(await tryPin(`check-ip-${crypto.randomUUID()}`, nobody, emailHash), 'wrong')
ok('email sign-in: an unknown email gets "wrong" like a wrong PIN; 5 tries on one email from one IP, then "too many tries" there but not from another IP')
for (let i = 6; i < 30; i++) assert.equal(await tryPin(`check-ip-${crypto.randomUUID()}`, nobody, emailHash), 'wrong')
assert.equal(await tryPin(`check-ip-${crypto.randomUUID()}`, nobody, emailHash), 'too_many')
ok('email sign-in: 30 tries on one email in an hour from anywhere, then "too many tries" from any IP')
const noAddress = await admin.rpc('pin_sign_in', { p_password: 'not-a-pin', p_legacy_pin: 'not-a-pin', p_ip_hash: null, p_ip_unknown: true })
assert.equal(noAddress.error?.code, '22023', 'pin_sign_in without an address hash is an error, not a try')
ok('PIN sign-in: a call without an address hash raises an error')
assert.equal(await rpc(admin, 'pin_in_use', { p_password: 'not-a-pin', p_pin: 'not-a-pin' }), false)
assert.equal(await rpc(admin, 'pin_change_check', { p_staff: pins.Rosie.id, p_old: 'not-a-pin', p_old_pin: 'not-a-pin', p_new: 'not-a-pin-either', p_new_pin: '00000000', p_ip_hash: `check-ip-${crypto.randomUUID()}`, p_ip_unknown: false }), 'wrong')
ok("Change PIN: a wrong PIN now is refused (and nobody's PIN changes here)")

// Forgot PIN (Phase 10, task 3). Both actions refuse without a real robot-check token.
const noRobotForgot = await client().functions.invoke('forgot-pin', { body: { action: 'request', email: 'nobody@example.invalid' } })
if (noRobotForgot.error?.context?.status === 404) console.log('skip forgot-pin is not deployed yet')
else {
  const bodies = [
    { action: 'request', email: 'nobody@example.invalid', captchaToken: 'not-a-real-token' },
    { action: 'reset', token: 'A'.repeat(43), newPin: '12345678' },
    { action: 'reset', token: 'A'.repeat(43), newPin: '12345678', captchaToken: 'not-a-real-token' },
  ]
  for (const refusedForgot of [noRobotForgot, ...(await Promise.all(bodies.map((body) => client().functions.invoke('forgot-pin', { body }))))]) {
    assert.equal(refusedForgot.error?.context?.status, 400)
    assert.match((await refusedForgot.error.context.json()).error, /robot check/)
  }
  ok('forgot-pin refuses a request or a reset without a real robot-check token')
}
for (const db of [client(), Rosie]) {
  assert.ok((await db.rpc('pin_reset_request', { p_email: 'x@y.nz', p_email_hash: 'x', p_ip_hash: 'x', p_ip_unknown: false, p_token_hash: 'x' })).error, 'pin_reset_request is service role only')
  assert.ok((await db.rpc('pin_reset_use', { p_token_hash: 'x', p_new_password: 'x', p_new_pin: '12345678', p_ip_hash: 'x', p_ip_unknown: false })).error, 'pin_reset_use is service role only')
}
ok('signed out and signed in, nobody but the Edge Function can ask for or use a reset link')

// The limits, with made-up hashes: 3 requests an hour per work email (known or not, same answers), 5 per address in 15
// minutes. The shop-wide cap of 50 reset emails a day isn't tried here (it would stop real resets for a day); the
// in-memory database check proves it.
const askLinkRow = async (email, emailHash, ip = `check-ip-${crypto.randomUUID()}`, tokenHash = `check-token-${crypto.randomUUID()}`) =>
  (await rpc(admin, 'pin_reset_request', { p_email: email, p_email_hash: emailHash, p_ip_hash: ip, p_ip_unknown: false, p_token_hash: tokenHash }))[0]
const askLink = async (...args) => (await askLinkRow(...args)).outcome
const forgotHash = `check-email-${crypto.randomUUID()}`
for (let i = 0; i < 3; i++) assert.equal(await askLink(nobody, forgotHash), 'none')
assert.equal(await askLink(nobody, forgotHash), 'too_many')
ok('Forgot PIN: 3 requests on one work email in an hour (from 3 addresses), then "too many" (the caller sees the same words)')
const forgotIp = `check-ip-${crypto.randomUUID()}`
for (let i = 0; i < 5; i++) assert.equal(await askLink(`nobody-${i}@example.invalid`, `check-email-${crypto.randomUUID()}`, forgotIp), 'none')
assert.equal(await askLink('nobody-5@example.invalid', `check-email-${crypto.randomUUID()}`, forgotIp), 'too_many')
ok('Forgot PIN: 5 requests from one address in 15 minutes, then "too many"')

// A link works once. Charlie gets a throwaway work email for this, then his own back. The 'ok' only uses the link up
// and logs it (as Charlie's own PIN reset, kept by RJ's reset like every PIN reset); the PIN itself is set by the
// Edge Function, which isn't called here, so nobody's PIN changes.
const charlieEmail = (await admin.from('staff_emails').select('work_email').eq('staff_id', pins.Charlie.id).maybeSingle()).data?.work_email ?? null
const throwaway = `check-${crypto.randomUUID()}@example.invalid`
await rpc(RJ, 'set_work_email', { p_staff: pins.Charlie.id, p_email: throwaway })
try {
  const linkHash = `check-token-${crypto.randomUUID()}`
  const sent = await askLinkRow(`  ${throwaway.toUpperCase()} `, `check-email-${crypto.randomUUID()}`, undefined, linkHash)
  assert.equal(sent.outcome, 'send')
  assert.equal(sent.email, throwaway, 'the link goes to the work email as stored, not as typed')
  const spendLink = async () =>
    (await rpc(admin, 'pin_reset_use', { p_token_hash: linkHash, p_new_password: `check-${crypto.randomUUID()}`, p_new_pin: String(10_000_000 + Math.floor(Math.random() * 89_999_999)), p_ip_hash: `check-ip-${crypto.randomUUID()}`, p_ip_unknown: false }))[0]
  const first = await spendLink()
  // A random 8-number PIN is almost never someone's (1 in millions); if it is, run the check again.
  assert.deepEqual(first, { outcome: 'ok', staff_id: pins.Charlie.id })
  assert.equal((await spendLink()).outcome, 'expired')
  ok('Forgot PIN: a link works once; the second try with it gets "expired or used"')
} finally {
  await rpc(RJ, 'set_work_email', { p_staff: pins.Charlie.id, p_email: charlieEmail })
}

// 2. Staff-only reads, and the sample data RJ's reset sets up
await rpc(RJ, 'reset_demo')
// Signed out, the tables aren't even granted (Phase 11, M7): reads and writes are "permission denied".
for (const table of ['tasks', 'cars', 'staff', 'task_log', 'staff_emails', 'job_history']) {
  const read = await client().from(table).select('*').limit(1)
  assert.equal(read.error?.code, '42501', `signed out, ${table} should be permission denied (got ${read.error?.code ?? `${read.data?.length} rows`})`)
}
assert.equal((await client().from('tasks').insert({ type: 'Other' })).error?.code, '42501')
assert.equal((await Rosie.from('task_log').insert({ staff_id: pins.Rosie.id, action: 'created' })).error?.code, '42501', 'signed in, a direct insert is permission denied too')
ok('signed out, no table can be read or written (no grants); signed in, no direct writes')
const cars = await Rosie.from('cars').select('rego, yard_id, status')
assert.equal(cars.data.length, 11)
assert.equal(new Set(cars.data.map((c) => c.yard_id)).size, 3)
assert.equal(new Set(cars.data.map((c) => c.status)).size, 4, 'sample cars have all four statuses')
const sample = await Rosie.from('tasks').select('status, flagged')
assert.equal(sample.data.filter((t) => t.status === 'done').length, 42)
assert.equal(sample.data.filter((t) => t.status === 'queued').length, 3)
assert.equal(sample.data.filter((t) => t.flagged).length, 2)
const sortedBefore = (await Rosie.from('task_log').select('id').eq('action', 'sorted_myself')).data.length
assert.equal(sortedBefore, 3)
ok('staff see the sample data: 11 cars in 3 yards, a week of 42 done jobs, 3 queued (one each for Eyad and Charlie, one for Any groomer)')

// 3. Roles are enforced by the database, not just the UI
const first = await rpc(Rosie, 'create_task', { p_type: 'Groom car', p_rego: 'GBA101' })
await refused(Rosie.rpc('start_task', { p_task: first }), /not allowed/, 'Rosie cannot start a task')
await refused(Eyad.rpc('create_task', { p_type: 'Other' }), /not allowed/, 'Eyad cannot create a task')
await refused(Rosie.rpc('save_car', { p_rego: 'GBA101', p_make: 'x', p_colour: 'Red' }), /not allowed/, 'Rosie cannot edit cars')
await refused(Tama.rpc('reset_demo'), /not allowed/, 'only RJ can reset')
await refused(Tama.rpc('cancel_task', { p_task: first }), /not allowed/, "Tama cannot cancel Rosie's task")
// With no update policy, row-level security lets a direct write through as "0 rows changed"; check nothing changed.
await Rosie.from('tasks').update({ status: 'done' }).eq('id', first)
const still = await Rosie.from('tasks').select('status').eq('id', first).single()
assert.equal(still.data.status, 'queued')
ok('a direct table write changes nothing')

// Two adds of the same new rego at once: one wins, the other is told it exists (no silent overwrite).
const adds = await Promise.allSettled(
  ['White', 'Black'].map((colour) => rpc(Eyad, 'save_car', { p_rego: 'GBZ999', p_make: 'Toyota Yaris', p_colour: colour, p_is_new: true })),
)
assert.equal(adds.filter((a) => a.status === 'fulfilled').length, 1, 'exactly one add wins')
assert.match(adds.find((a) => a.status === 'rejected').reason.message, /Rego already exists/)
ok('two adds of the same new rego at once: one wins, the other gets "Rego already exists"')

// Editing a queued task: the asker, Tracy or RJ only; logged as 'edited'.
const changes = { p_task: first, p_details: 'Now for a 4pm pickup', p_rego: 'GBA202', p_priority: 'high', p_start_by: null, p_done_by: null, p_expected_edited_at: null, p_assigned_to: null }
const Martin = people.Martin
const Tracy = people.Tracy
await refused(Martin.rpc('update_task', changes), /not allowed/, "Martin cannot edit Rosie's task")
await refused(Eyad.rpc('update_task', changes), /not allowed/, 'Eyad cannot edit a task')
await rpc(Tracy, 'update_task', changes)
const editedRow = await Rosie.from('tasks').select('priority, rego, edited_at').eq('id', first).single()
assert.equal(editedRow.data.priority, 'high')
assert.equal(editedRow.data.rego, 'GBA202')
assert.ok(editedRow.data.edited_at)
const editedLog = await Rosie.from('task_log').select('action').eq('task_id', first).eq('action', 'edited')
assert.equal(editedLog.data.length, 1)
ok("Tracy can edit Rosie's queued task (logged); Martin and Eyad cannot")
// A change from a copy made before Tracy's edit (a stale one-tap priority) is refused and changes nothing.
await refused(RJ.rpc('update_task', { ...changes, p_priority: 'low' }), /Someone just changed this job/, "RJ's stale priority tap is refused")
assert.equal((await Rosie.from('tasks').select('priority').eq('id', first).single()).data.priority, 'high')
ok("a change from an old copy is refused, so it can't undo Tracy's edit")
const { p_assigned_to: _assignedTo, ...oldAppChanges } = changes
// The 7-argument stub was dropped in Phase 17 (20261208000000_drop_old_update_task.sql), so this finds no function.
await refused(RJ.rpc('update_task', oldAppChanges), /Could not find the function/, 'the dropped 7-argument update_task is not found')

// Shift status: only Eyad sets his own.
await refused(Rosie.rpc('set_shift_status', { p_status: 'off' }), /not allowed/, 'Rosie cannot set the shift status')
await rpc(Eyad, 'set_shift_status', { p_status: 'on_break' })
const onBreak = await Rosie.from('staff').select('shift_status').eq('name', 'Eyad').single()
assert.equal(onBreak.data.shift_status, 'on_break')
ok('Eyad goes on a break and the office can read it')

// Yard layouts (Phase 6, groomers too since Phase 12): sales can't save one, and a bay with a car in it can't be removed.
assert.deepEqual((await Rosie.from('yards').select('id').order('sort')).data.map((y) => y.id), ['moorhouse', 'st-david'])
const yardName = (await Rosie.from('yards').select('name').eq('id', 'moorhouse').single()).data.name
const yardSections = (await Rosie.from('sections').select('*').eq('yard_id', 'moorhouse')).data
const yardSlots = (await Rosie.from('slots').select('*').eq('yard_id', 'moorhouse')).data
const parked = (await Rosie.from('cars').select('rego, slot').eq('yard_id', 'moorhouse').limit(1).single()).data
const layoutArgs = (slots) => ({
  p_yard: 'moorhouse',
  p_name: yardName,
  p_sections: yardSections.map(({ yard_id: _yard, ...section }) => section),
  p_slots: slots.map(({ yard_id: _yard, ...bay }) => bay),
})
await refused(Rosie.rpc('save_yard_layout', layoutArgs(yardSlots)), /not allowed/, 'Rosie cannot save a yard layout')
await refused(
  Tracy.rpc('save_yard_layout', layoutArgs(yardSlots.filter((b) => b.code !== parked.slot))),
  new RegExp(`Move ${parked.rego} out of bay ${parked.slot} first`),
  'a bay with a car in it cannot be removed',
)
await rpc(Tracy, 'save_yard_layout', layoutArgs(yardSlots))
await rpc(Eyad, 'save_yard_layout', layoutArgs(yardSlots))
const yardLog = await Rosie.from('task_log').select('id').eq('action', 'yard_edited')
assert.equal(yardLog.data.length, 2)
assert.equal((await Rosie.from('slots').select('code').eq('yard_id', 'moorhouse')).data.length, yardSlots.length)
ok('Tracy, RJ and the groomers save a yard layout (logged), sales cannot; a bay with a car in it cannot be removed')

// Car status: Eyad sets any, the office only Sold; a finished Groom job makes the car Ready (all logged).
await refused(Rosie.rpc('set_car_status', { p_rego: 'GBB616', p_status: 'ready' }), /not allowed/, 'Rosie cannot mark a car ready')
await rpc(Rosie, 'set_car_status', { p_rego: 'GBC838', p_status: 'sold' })
await rpc(Eyad, 'set_car_status', { p_rego: 'GBC838', p_status: 'on_hold' })
const groomJob = await rpc(Tama, 'create_task', { p_type: 'Groom car', p_rego: 'GBB616', p_assigned_to: pins.Eyad.id })
await rpc(Eyad, 'start_task', { p_task: groomJob })
await rpc(Eyad, 'finish_task', { p_task: groomJob })
const carStatus = await Rosie.from('cars').select('rego, status').in('rego', ['GBB616', 'GBC838'])
assert.deepEqual(Object.fromEntries(carStatus.data.map((c) => [c.rego, c.status])), { GBB616: 'ready', GBC838: 'on_hold' })
const statusLog = await Rosie.from('task_log').select('id').eq('action', 'car_status')
assert.equal(statusLog.data.length, 3)
ok('Rosie can mark a car sold but not ready; Eyad sets any status; a finished Groom job makes the car Ready')

// Photos (Phase 6): only Eyad uploads, only on a finished job, up to 3; staff and nobody else read them; only Tracy and RJ delete.
const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
const photoPath = () => `${groomJob}/${crypto.randomUUID()}.jpg`
const upload = (db, path) => db.storage.from('job-photos').upload(path, jpeg, { contentType: 'image/jpeg' })
assert.ok((await upload(Rosie, photoPath())).error, 'Rosie cannot upload a photo')
ok('Rosie cannot upload a photo')
// Phase 11 (M4): a groomer uploads only into the folder of their own finished job, at most 3 files there.
assert.ok((await upload(Charlie, photoPath())).error, "Charlie cannot upload into Eyad's job folder")
ok("Charlie cannot upload a photo into Eyad's job")
const photoPaths = [photoPath(), photoPath(), photoPath()]
for (const path of photoPaths) assert.ifError((await upload(Eyad, path)).error)
for (const path of photoPaths) await rpc(Eyad, 'add_task_photo', { p_task: groomJob, p_path: path })
assert.ok((await upload(Eyad, photoPath())).error, 'a 4th file in one job folder is refused by storage')
assert.ok((await Rosie.storage.from('job-photos').createSignedUrl(photoPaths[0], 60)).data?.signedUrl, 'staff get a signed link')
assert.ok(!(await client().storage.from('job-photos').createSignedUrl(photoPaths[0], 60)).data?.signedUrl, 'signed out: no link')
assert.equal((await Eyad.storage.from('job-photos').remove([photoPaths[0]])).data?.length ?? 0, 0, 'Eyad cannot delete a photo')
assert.equal((await RJ.storage.from('job-photos').remove(photoPaths)).data?.length, 3, 'RJ deletes them (and cleans up)')
ok('Eyad adds up to 3 photos to his finished job (a 4th file is refused); staff get signed links, signed-out visitors do not; only RJ and Tracy delete')
assert.equal((await Rosie.from('task_log').select('id').eq('action', 'photo_added').eq('task_id', groomJob)).data.length, 3)
ok('each photo is logged (so other devices reload)')

// Staff management (Phase 7): only Tracy and RJ, and the rules hold in the database.
const Jean = people.Jean
const staffArgs = (name, p_role) => ({ p_staff: pins[name].id, p_name: name, p_role })
await refused(Rosie.rpc('update_staff', staffArgs('Tama', 'manager')), /not allowed/, 'Rosie cannot change staff')
await refused(Eyad.rpc('set_staff_active', { p_staff: pins.Jean.id, p_active: false }), /not allowed/, 'Eyad cannot turn a login off')
await refused(RJ.rpc('set_staff_active', { p_staff: pins.RJ.id, p_active: false }), /your own login/, 'RJ cannot turn off his own login')
await refused(Tracy.rpc('update_staff', staffArgs('RJ', 'manager')), /Only a general manager/, 'Tracy cannot change RJ')
await refused(RJ.rpc('update_staff', staffArgs('RJ', 'manager')), /at least one active general manager/, 'the only GM cannot step down')
await refused(Tracy.rpc('log_pin_reset', { p_staff: pins.RJ.id }), /manager's PIN/, "Tracy cannot reset RJ's PIN")
// Phase 11 (M3): nobody resets their own PIN on the Staff page (only the database check here: nobody's PIN changes).
await refused(Tracy.rpc('log_pin_reset', { p_staff: pins.Tracy.id }), /Use Change PIN on your Profile/, 'Tracy cannot reset her own PIN')
await refused(RJ.rpc('log_pin_reset', { p_staff: pins.RJ.id }), /Use Change PIN on your Profile/, 'RJ cannot reset his own PIN')
await refused(Tracy.rpc('update_staff', staffArgs('Jean', 'manager')), /change or appoint managers/, 'Tracy cannot make anyone a manager')
await rpc(Tracy, 'update_staff', { ...staffArgs('Jean', 'sales'), p_name: 'Jeanie' })
assert.equal((await Rosie.from('staff').select('name').eq('id', pins.Jean.id).single()).data.name, 'Jeanie')
await rpc(Tracy, 'update_staff', staffArgs('Jean', 'sales'))
ok('Tracy renames Jean and back (logged); Rosie and Eyad cannot change staff; the GM rules hold')
// A turned-off login can't read or write, even with a session it already had, and leaves the picker.
await rpc(RJ, 'set_staff_active', { p_staff: pins.Jean.id, p_active: false })
assert.deepEqual((await Jean.from('tasks').select('id')).data, [])
await refused(Jean.rpc('create_task', { p_type: 'Other' }), /turned off/, 'a turned-off login cannot send a job')
await rpc(RJ, 'set_staff_active', { p_staff: pins.Jean.id, p_active: true })
assert.ok((await Jean.from('tasks').select('id')).data.length > 0, 'back on, Jean reads again')
ok('turned off, Jean reads nothing and cannot write; turned back on, all works again')
// The Edge Function (once deployed) refuses anyone but Tracy and RJ. Nobody's PIN is changed here.
const fn = await Rosie.functions.invoke('manage-staff', { body: { action: 'reset_pin', staffId: pins.Tama.id } })
if (fn.error?.context?.status === 404) console.log('skip manage-staff is not deployed yet')
else {
  assert.ok(fn.error, 'Rosie cannot reset a PIN')
  assert.match((await fn.error.context.json()).error, /not allowed/)
  ok('manage-staff refuses Rosie a PIN reset')
}

// Push subscriptions: each person adds and removes only their own, and nobody else can read them.
const fakeDevice = { p_endpoint: `https://fcm.googleapis.com/fcm/send/check-${crypto.randomUUID()}`, p_p256dh: 'BPcheck', p_auth: 'check', p_device: 'Check script' }
const mine = async (db) => (await db.from('push_subscriptions').select('endpoint').eq('endpoint', fakeDevice.p_endpoint)).data ?? []
await refused(Rosie.rpc('save_push_subscription', { ...fakeDevice, p_endpoint: 'https://evil.example/x' }), /push_subscriptions_endpoint_check/, 'only real push services')
await refused(Rosie.rpc('end_sessions', { p_user: pins.Tama.id }), /permission denied/, 'nobody but the Edge Function ends sessions')
await rpc(Rosie, 'save_push_subscription', fakeDevice)
assert.equal((await mine(Rosie)).length, 1)
assert.equal((await mine(Tama)).length, 0)
assert.equal((await mine(client())).length, 0)
await rpc(Tama, 'remove_push_subscription', { p_endpoint: fakeDevice.p_endpoint })
assert.equal((await mine(Rosie)).length, 1, 'Tama cannot remove a subscription that is not hers')
await rpc(Rosie, 'remove_push_subscription', { p_endpoint: fakeDevice.p_endpoint })
assert.equal((await mine(Rosie)).length, 0)
ok('push subscriptions: own ones only, invisible to others and to signed-out visitors')

// 4. The one-job lock under two requests at once
const forEyad = { p_assigned_to: pins.Eyad.id }
await refused(Tama.rpc('create_task', { p_type: 'Move to main yard', p_rego: 'GBB404', ...forEyad }), /no main yard/, 'the Move to main yard job is refused')
const second = await rpc(Tama, 'create_task', { p_type: 'Move to storage yard', p_rego: 'GBB404', ...forEyad })
const third = await rpc(Tama, 'create_task', { p_type: 'Move to storage yard', p_rego: 'GBB505', ...forEyad })
const starts = await Promise.allSettled([rpc(Eyad, 'start_task', { p_task: second }), rpc(Eyad, 'start_task', { p_task: third })])
assert.equal(starts.filter((s) => s.status === 'fulfilled').length, 1, 'exactly one start wins')
const sends = await Promise.allSettled([rpc(Rosie, 'create_task', { p_type: 'Other', ...forEyad }), rpc(Tama, 'create_task', { p_type: 'Other', ...forEyad })])
assert.ok(sends.every((s) => s.status === 'rejected' && /busy/.test(s.reason.message)), 'both asked to choose')
assert.ok(await rpc(Rosie, 'create_task', { p_type: 'Other' }), 'a job for Any groomer never prompts')
const inProgress = await Rosie.from('tasks').select('id').eq('status', 'in_progress')
assert.equal(inProgress.data.length, 1)
ok('two starts at once: one wins; two sends to a busy groomer: both asked to choose; Any groomer never asks')
await refused(people.Tracy.rpc('update_staff', { p_staff: pins.Eyad.id, p_name: 'Eyad', p_role: 'sales' }), /job in progress/, "Eyad's role cannot change mid-job")
const started = (await Rosie.from('tasks').select('id').eq('status', 'in_progress').single()).data.id
await refused(RJ.rpc('update_task', { ...changes, p_task: started }), /Only a queued task/, 'a started task cannot be edited, even by RJ')
assert.equal(await rpc(Rosie, 'create_task', { p_type: 'Other', p_choice: 'self' }), null)
const log = await Rosie.from('task_log').select('action').eq('action', 'sorted_myself')
assert.equal(log.data.length, sortedBefore + 1)
ok('"I\'ll sort it myself" is logged')

// Phase 8: more than one groomer. Each part starts from the sample data: Eyad has GBB404 queued, Charlie GBB616, and GBC838 is for Any groomer.
await rpc(RJ, 'reset_demo')
const queuedId = async (rego) => (await Rosie.from('tasks').select('id').eq('rego', rego).eq('status', 'queued').single()).data.id
const logRows = async (task, action) => (await Rosie.from('task_log').select('note').eq('task_id', task).eq('action', action)).data
const taskRow = async (task) => (await Rosie.from('tasks').select('status, assigned_to, started_at').eq('id', task).single()).data
const anyJob = await queuedId('GBC838')
const claims = await Promise.allSettled([rpc(Eyad, 'claim_task', { p_task: anyJob }), rpc(Charlie, 'claim_task', { p_task: anyJob })])
assert.equal(claims.filter((c) => c.status === 'fulfilled').length, 1, 'exactly one claim wins')
const winner = claims[0].status === 'fulfilled' ? 'Eyad' : 'Charlie'
assert.match(claims.find((c) => c.status === 'rejected').reason.message, new RegExp(`${winner}'s already on it\\.`))
const claimed = await taskRow(anyJob)
assert.equal(claimed.status, 'in_progress')
assert.equal(claimed.assigned_to, pins[winner].id)
assert.equal((await logRows(anyJob, 'claimed')).length, 1)
ok(`two groomers claim the same Any-groomer job at once: ${winner} wins, the other gets "${winner}'s already on it."`)

// One job per groomer: a groomer with a job in progress can't start their own queued job or claim another.
const winnerDb = people[winner]
const ownQueued = await queuedId(winner === 'Eyad' ? 'GBB404' : 'GBB616')
const anotherAny = await rpc(Rosie, 'create_task', { p_type: 'Other' })
await refused(winnerDb.rpc('start_task', { p_task: ownQueued }), /already have a job in progress/, `${winner} cannot start a second job`)
await refused(winnerDb.rpc('claim_task', { p_task: anotherAny }), /already have a job in progress/, `${winner} cannot claim a second job`)

// Sales logins can't claim, start or release; a groomer can't release; Tracy can, and it frees the groomer's lock.
await refused(Rosie.rpc('claim_task', { p_task: anotherAny }), /not allowed/, 'a sales login cannot claim')
await refused(Rosie.rpc('start_task', { p_task: ownQueued }), /not allowed/, 'a sales login cannot start')
await refused(Rosie.rpc('release_task', { p_task: anyJob, p_to: null }), /not allowed/, 'a sales login cannot release')
await refused(winnerDb.rpc('release_task', { p_task: anyJob, p_to: pins[winner].id }), /not allowed/, 'a groomer cannot release a job')
await refused(Tracy.rpc('release_task', { p_task: ownQueued, p_to: null }), /Only a job in progress can be put back/, 'only a job in progress can be put back')
await rpc(Tracy, 'release_task', { p_task: anyJob, p_to: pins[winner].id })
const released = await taskRow(anyJob)
assert.equal(released.status, 'queued')
assert.equal(released.assigned_to, pins[winner].id)
assert.equal(released.started_at, null)
assert.equal((await logRows(anyJob, 'released')).length, 1)
await rpc(winnerDb, 'start_task', { p_task: anyJob })
ok('a manager puts a job in progress back in the queue (logged, start time cleared, lock freed); sales and groomers cannot')

// Release can hand the job to another groomer or to Any groomer (null); the lock is freed either way.
const other = winner === 'Eyad' ? 'Charlie' : 'Eyad'
await rpc(Tracy, 'release_task', { p_task: anyJob, p_to: pins[other].id })
assert.equal((await taskRow(anyJob)).assigned_to, pins[other].id)
await rpc(people[other], 'start_task', { p_task: anyJob })
await rpc(Tracy, 'release_task', { p_task: anyJob, p_to: null })
const toAny = await taskRow(anyJob)
assert.equal(toAny.status, 'queued')
assert.equal(toAny.assigned_to, null)
ok('release_task hands a job to another groomer, or to Any groomer (null)')

// update_task changes who a queued job is for; the new groomer must be an active groomer.
const forArgs = { p_task: anyJob, p_details: 'Front line for the weekend', p_rego: 'GBC838', p_priority: 'medium', p_start_by: null, p_done_by: null, p_expected_edited_at: null }
await rpc(Tracy, 'update_task', { ...forArgs, p_assigned_to: pins[other].id })
assert.equal((await taskRow(anyJob)).assigned_to, pins[other].id)
await refused(Tracy.rpc('update_task', { ...forArgs, p_assigned_to: pins.Rosie.id }), /Pick a groomer who's on the board, or Any groomer\./, 'a job cannot be for a non-groomer')
ok('update_task moves a queued job to another groomer, and refuses a non-groomer')

// Off moves a groomer's queued jobs to Any groomer (logged with the reason); a break moves nothing.
await rpc(RJ, 'reset_demo')
const eyadQueued = await queuedId('GBB404')
const charlieQueued = await queuedId('GBB616')
await rpc(Charlie, 'set_shift_status', { p_status: 'on_break' })
assert.equal((await taskRow(charlieQueued)).assigned_to, pins.Charlie.id, 'a break moves nothing')
await rpc(Eyad, 'set_shift_status', { p_status: 'off' })
assert.equal((await taskRow(eyadQueued)).assigned_to, null)
assert.deepEqual(await logRows(eyadQueued, 'reassigned'), [{ note: 'Eyad is off' }])
ok('Eyad goes Off: his queued job moves to Any groomer with a "reassigned" log row; Charlie on a break keeps his')
await rpc(Eyad, 'set_shift_status', { p_status: 'on_shift' })
await rpc(Charlie, 'set_shift_status', { p_status: 'on_shift' })

// Hide (the login off) does the same. Charlie is put back afterwards: login on, On shift, queue restored by the reset.
await rpc(RJ, 'reset_demo')
const hiddenQueued = await queuedId('GBB616')
await rpc(RJ, 'set_staff_active', { p_staff: pins.Charlie.id, p_active: false })
assert.equal((await taskRow(hiddenQueued)).assigned_to, null)
assert.deepEqual(await logRows(hiddenQueued, 'reassigned'), [{ note: 'Charlie is no longer on the board' }])
await rpc(RJ, 'set_staff_active', { p_staff: pins.Charlie.id, p_active: true })
ok('hiding Charlie moves his queued job to Any groomer with a "reassigned" log row; he is back on afterwards')

// Car notes ride on the car_saved and car_removed log rows, and are capped at 200 characters.
const carNote = async (rego, action) => (await Rosie.from('task_log').select('note').eq('rego', rego).eq('action', action).single()).data.note
await rpc(Eyad, 'save_car', { p_rego: 'GBZ998', p_make: 'Toyota Yaris', p_colour: 'White', p_is_new: true, p_note: '  Came back from the panel shop ' })
assert.equal(await carNote('GBZ998', 'car_saved'), 'Came back from the panel shop')
await refused(Eyad.rpc('save_car', { p_rego: 'GBZ998', p_make: 'Toyota Yaris', p_colour: 'White', p_note: 'x'.repeat(201) }), /up to 200 characters/, 'a car note over 200 characters is refused')
await rpc(Charlie, 'remove_car', { p_rego: 'GBZ998', p_note: 'Sold on, gone to the new owner' })
assert.equal(await carNote('GBZ998', 'car_removed'), 'Sold on, gone to the new owner')
ok('car notes are saved on the car_saved and car_removed log rows (trimmed, 200 characters at most)')

// 5. Realtime: Rosie sends, Eyad hears about it; a signed-out listener hears no car or task data.
const outsider = client()
const overheard = []
const outsiderChannel = outsider.channel('check-outsider')
for (const table of ['task_log', 'tasks', 'cars', 'staff', 'slots', 'task_photos']) {
  outsiderChannel.on('postgres_changes', { event: '*', schema: 'public', table }, (m) => overheard.push(m))
}
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('the signed-out listener did not connect')), 10_000)
  outsiderChannel.subscribe((status) => {
    if (status !== 'SUBSCRIBED') return
    clearTimeout(timer)
    resolve()
  })
})
const heard = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Eyad heard nothing within 10 s')), 10_000)
  const channel = Eyad.channel('check')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'task_log' }, () => {
      clearTimeout(timer)
      resolve(Date.now())
    })
    .subscribe(async (status, err) => {
      if (status !== 'SUBSCRIBED') return console.log(`     realtime: ${status} ${err?.message ?? ''}`)
      const sent = Date.now()
      await rpc(Rosie, 'create_task', { p_type: 'Airport pickup', p_choice: 'queue' })
      heard.then((at) => console.log(`ok   Eyad saw Rosie's new task live in ${at - sent} ms`)).finally(() => Eyad.removeChannel(channel))
    })
})
await heard
// A car removed (its rego is the key) and a reset (every job and log row deleted) while the outsider listens.
// The Phase 8 checks reset the board, so the test car is put back before it's removed.
await rpc(Eyad, 'save_car', { p_rego: 'GBZ999', p_make: 'Toyota Yaris', p_colour: 'White' })
await rpc(Eyad, 'remove_car', { p_rego: 'GBZ999' })
await rpc(RJ, 'reset_demo')
await new Promise((resolve) => setTimeout(resolve, 3000))
await outsider.removeChannel(outsiderChannel)
const leaked = overheard.filter((m) => m.table !== 'task_log' || m.eventType !== 'DELETE' || Object.keys(m.old).some((k) => k !== 'id'))
assert.deepEqual(leaked, [], 'a signed-out listener got car or task data')
ok(`a signed-out Realtime listener got no car or task data (${overheard.length} bare log ids from the reset)`)

// Clean up
await rpc(RJ, 'reset_demo')
const backOn = await Rosie.from('staff').select('shift_status').eq('name', 'Eyad').single()
assert.equal(backOn.data.shift_status, 'on_shift')
const charlieBack = (await Rosie.from('staff').select('shift_status, active').eq('name', 'Charlie').single()).data
assert.deepEqual(charlieBack, { shift_status: 'on_shift', active: true })
ok('reset: sample data back, Eyad and Charlie back on shift')

await signOutAll()
// Phase 11 (M1): an ended session's token, though not expired, reads nothing.
const ended = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${sessions[0].token}` } } })
assert.deepEqual((await ended.from('staff').select('id')).data, [], "a signed-out session's token reads nothing")
ok(`all ${sessions.length} sessions signed out; a signed-out token reads nothing`)
process.exit(0)
