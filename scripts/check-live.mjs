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

// 2. Staff-only reads, and the sample data RJ's reset sets up
await rpc(RJ, 'reset_demo')
const anon = await client().from('tasks').select('id')
assert.deepEqual(anon.data, [])
const cars = await Rosie.from('cars').select('rego, yard_id, status')
assert.equal(cars.data.length, 11)
assert.equal(new Set(cars.data.map((c) => c.yard_id)).size, 3)
assert.equal(new Set(cars.data.map((c) => c.status)).size, 4, 'sample cars have all four statuses')
const sample = await Rosie.from('tasks').select('status, flagged')
assert.equal(sample.data.filter((t) => t.status === 'done').length, 39)
assert.equal(sample.data.filter((t) => t.status === 'queued').length, 1)
assert.equal(sample.data.filter((t) => t.flagged).length, 2)
const sortedBefore = (await Rosie.from('task_log').select('id').eq('action', 'sorted_myself')).data.length
assert.equal(sortedBefore, 3)
ok('signed out sees nothing; staff see the sample data: 11 cars in 3 yards, a week of 39 done jobs, 1 queued')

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
const changes = { p_task: first, p_details: 'Now for a 4pm pickup', p_rego: 'GBA202', p_priority: 'high', p_start_by: null, p_done_by: null, p_expected_edited_at: null }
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
const { p_expected_edited_at: _expected, ...oldAppChanges } = changes
await refused(RJ.rpc('update_task', oldAppChanges), /Refresh the page/, 'a page still running the old app is asked to refresh')

// Shift status: only Eyad sets his own.
await refused(Rosie.rpc('set_shift_status', { p_status: 'off' }), /not allowed/, 'Rosie cannot set the shift status')
await rpc(Eyad, 'set_shift_status', { p_status: 'on_break' })
const onBreak = await Rosie.from('staff').select('shift_status').eq('name', 'Eyad').single()
assert.equal(onBreak.data.shift_status, 'on_break')
ok('Eyad goes on a break and the office can read it')

// Yard layouts (Phase 6): only Tracy and RJ save one, and a bay with a car in it can't be removed.
const yardName = (await Rosie.from('yards').select('name').eq('id', 'main').single()).data.name
const mainSections = (await Rosie.from('sections').select('*').eq('yard_id', 'main')).data
const mainSlots = (await Rosie.from('slots').select('*').eq('yard_id', 'main')).data
const parkedInMain = (await Rosie.from('cars').select('rego, slot').eq('yard_id', 'main').limit(1).single()).data
const layoutArgs = (slots) => ({
  p_yard: 'main',
  p_name: yardName,
  p_sections: mainSections.map(({ yard_id: _yard, ...section }) => section),
  p_slots: slots.map(({ yard_id: _yard, ...bay }) => bay),
})
await refused(Rosie.rpc('save_yard_layout', layoutArgs(mainSlots)), /not allowed/, 'Rosie cannot save a yard layout')
await refused(Eyad.rpc('save_yard_layout', layoutArgs(mainSlots)), /not allowed/, 'Eyad cannot save a yard layout')
await refused(
  Tracy.rpc('save_yard_layout', layoutArgs(mainSlots.filter((b) => b.code !== parkedInMain.slot))),
  new RegExp(`Move ${parkedInMain.rego} out of bay ${parkedInMain.slot} first`),
  'a bay with a car in it cannot be removed',
)
await rpc(Tracy, 'save_yard_layout', layoutArgs(mainSlots))
const yardLog = await Rosie.from('task_log').select('id').eq('action', 'yard_edited')
assert.equal(yardLog.data.length, 1)
assert.equal((await Rosie.from('slots').select('code').eq('yard_id', 'main')).data.length, mainSlots.length)
ok('only Tracy and RJ save a yard layout (logged); a bay with a car in it cannot be removed')

// Car status: Eyad sets any, the office only Sold; a finished Groom job makes the car Ready (all logged).
await refused(Rosie.rpc('set_car_status', { p_rego: 'GBB616', p_status: 'ready' }), /not allowed/, 'Rosie cannot mark a car ready')
await rpc(Rosie, 'set_car_status', { p_rego: 'GBC838', p_status: 'sold' })
await rpc(Eyad, 'set_car_status', { p_rego: 'GBC838', p_status: 'on_hold' })
const groomJob = await rpc(Tama, 'create_task', { p_type: 'Groom car', p_rego: 'GBB616' })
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
const photoPaths = [photoPath(), photoPath(), photoPath(), photoPath()]
for (const path of photoPaths) assert.ifError((await upload(Eyad, path)).error)
for (const path of photoPaths.slice(0, 3)) await rpc(Eyad, 'add_task_photo', { p_task: groomJob, p_path: path })
await refused(Eyad.rpc('add_task_photo', { p_task: groomJob, p_path: photoPaths[3] }), /Up to 3 photos a job/, 'a 4th photo on one job is refused')
assert.ok((await Rosie.storage.from('job-photos').createSignedUrl(photoPaths[0], 60)).data?.signedUrl, 'staff get a signed link')
assert.ok(!(await client().storage.from('job-photos').createSignedUrl(photoPaths[0], 60)).data?.signedUrl, 'signed out: no link')
assert.equal((await Eyad.storage.from('job-photos').remove([photoPaths[0]])).data?.length ?? 0, 0, 'Eyad cannot delete a photo')
assert.equal((await RJ.storage.from('job-photos').remove(photoPaths)).data?.length, 4, 'RJ deletes them (and cleans up)')
ok('Eyad adds up to 3 photos to a finished job; staff get signed links, signed-out visitors do not; only RJ and Tracy delete')

// 4. The one-job lock under two requests at once
const second = await rpc(Tama, 'create_task', { p_type: 'Move to main yard', p_rego: 'GBB404' })
const starts = await Promise.allSettled([rpc(Eyad, 'start_task', { p_task: first }), rpc(Eyad, 'start_task', { p_task: second })])
assert.equal(starts.filter((s) => s.status === 'fulfilled').length, 1, 'exactly one start wins')
const sends = await Promise.allSettled([rpc(Rosie, 'create_task', { p_type: 'Other' }), rpc(Tama, 'create_task', { p_type: 'Other' })])
assert.ok(sends.every((s) => s.status === 'rejected' && /busy/.test(s.reason.message)), 'both asked to choose')
const inProgress = await Rosie.from('tasks').select('id').eq('status', 'in_progress')
assert.equal(inProgress.data.length, 1)
ok('two starts at once: one wins; two sends while busy: both asked to choose')
const started = (await Rosie.from('tasks').select('id').eq('status', 'in_progress').single()).data.id
await refused(RJ.rpc('update_task', { ...changes, p_task: started }), /Only a queued task/, 'a started task cannot be edited, even by RJ')
assert.equal(await rpc(Rosie, 'create_task', { p_type: 'Other', p_choice: 'self' }), null)
const log = await Rosie.from('task_log').select('action').eq('action', 'sorted_myself')
assert.equal(log.data.length, sortedBefore + 1)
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
const backOn = await Rosie.from('staff').select('shift_status').eq('name', 'Eyad').single()
assert.equal(backOn.data.shift_status, 'on_shift')
ok('reset: sample data back, Eyad back on shift')
process.exit(0)
