// A scripted check of the live Supabase project, signed in as the real staff logins:
// sign-in and wrong PINs, roles enforced by the database, the one-job lock under two requests at once,
// staff-only reads, and Realtime. Ends with RJ's reset, so the board is clean afterwards.
//
//   node --env-file=.env.local scripts/check-live.mjs
//
// Reads the PINs from docs/demo-logins.local.md (made by create-logins.mjs) and never prints them.

import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
const pins = Object.fromEntries(
  [...readFileSync('docs/demo-logins.local.md', 'utf8').matchAll(/^\| (\w+) \| \w+ \| (\S+@groomersbay\.test) \| (\d{6}) \|$/gm)].map(
    ([, name, email, pin]) => [name, { email, pin }],
  ),
)
assert.equal(Object.keys(pins).length, 8, 'expected 8 logins in docs/demo-logins.local.md')

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
async function as(name) {
  const db = client()
  const { error } = await db.auth.signInWithPassword({ email: pins[name].email, password: pins[name].pin })
  if (error) throw new Error(`${name} could not sign in: ${error.message}`)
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
const wrong = await client().auth.signInWithPassword({ email: pins.Rosie.email, password: '000000' === pins.Rosie.pin ? '111111' : '000000' })
assert.equal(wrong.error?.code, 'invalid_credentials')
ok('a wrong PIN is refused')
const people = {}
for (const name of Object.keys(pins)) people[name] = await as(name)
ok('all 8 staff sign in with their PIN')
const { Rosie, Tama, Eyad, RJ } = people

// 2. Staff-only reads
const anon = await client().from('tasks').select('id')
assert.deepEqual(anon.data, [])
const cars = await Rosie.from('cars').select('rego')
assert.equal(cars.data.length, 6)
ok('signed out sees nothing; staff see the 6 cars')

// 3. Roles are enforced by the database, not just the UI
await rpc(RJ, 'reset_demo')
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

// 4. The one-job lock under two requests at once
const second = await rpc(Tama, 'create_task', { p_type: 'Move to main yard', p_rego: 'GBB404' })
const starts = await Promise.allSettled([rpc(Eyad, 'start_task', { p_task: first }), rpc(Eyad, 'start_task', { p_task: second })])
assert.equal(starts.filter((s) => s.status === 'fulfilled').length, 1, 'exactly one start wins')
const sends = await Promise.allSettled([rpc(Rosie, 'create_task', { p_type: 'Other' }), rpc(Tama, 'create_task', { p_type: 'Other' })])
assert.ok(sends.every((s) => s.status === 'rejected' && /busy/.test(s.reason.message)), 'both asked to choose')
const inProgress = await Rosie.from('tasks').select('id').eq('status', 'in_progress')
assert.equal(inProgress.data.length, 1)
ok('two starts at once: one wins; two sends while busy: both asked to choose')
assert.equal(await rpc(Rosie, 'create_task', { p_type: 'Other', p_choice: 'self' }), null)
const log = await Rosie.from('task_log').select('action').eq('action', 'sorted_myself')
assert.equal(log.data.length, 1)
ok('"I\'ll sort it myself" is logged')

// 5. Realtime: Rosie sends, Eyad hears about it
const heard = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Eyad heard nothing within 10 s')), 10_000)
  const channel = Eyad.channel('check')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, () => {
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

// Clean up
await rpc(RJ, 'reset_demo')
ok('reset: board clean, cars back')
process.exit(0)
