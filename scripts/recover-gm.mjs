// The PIN_PEPPER recovery (CLAUDE.md): after PIN_PEPPER is lost or changed, every login whose PIN was set with the
// old one is locked out, and a general manager can't reset their own PIN on the Staff page. This gives one active
// general manager a new 8-number PIN made with the PIN_PEPPER Supabase holds now, signs them out everywhere and logs
// it as their own PIN reset (like Forgot PIN). They then sign in with it as usual and reset everyone else on the Staff
// page. Safe to run again: each run is a new PIN.
//
// Put the pepper in this shell's environment from your saved copy, so it never lands in the shell history:
//   PowerShell:  $env:PIN_PEPPER = (Get-Content '<path to your saved copy>' -Raw).Trim()
//   Git Bash:    read -rs PIN_PEPPER && export PIN_PEPPER      (then paste it; nothing is shown)
// Then, with the SHA-256 that `supabase secrets list` shows for PIN_PEPPER:
//   node --env-file=.env.local scripts/recover-gm.mjs --project <project ref> --login <gm login> --pepper-sha256 <digest>
// It refuses unless the SHA-256 of the pepper you gave (trimmed) is that digest, so a wrong saved copy can't lock the
// general manager out further. Afterwards clear it: `Remove-Item Env:PIN_PEPPER` (PowerShell) or `unset PIN_PEPPER`.
//
// Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (.env.local). --project is the first part of the Supabase URL,
// or `local` for the local stack, so it can't run against the wrong project by accident. The new PIN is printed once,
// to this terminal only: nothing is written to a file or the repo. The PIN and its Auth password are made exactly as
// the Edge Functions make them (_shared/guard.ts).

import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'
import { legacyPin, pinMark, pinPassword, readPepper } from '../supabase/functions/_shared/guard.ts'
import { uniquePin } from '../supabase/functions/manage-staff/logic.ts'

const arg = (name) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : undefined)
const fail = (words) => {
  console.error(words)
  process.exit(1)
}

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) fail('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.')
const host = new URL(url).hostname
const target = host === '127.0.0.1' || host === 'localhost' ? 'local' : host.split('.')[0]
if (arg('project') !== target) fail(`This sets a general manager's PIN. Run it with --project ${target} if that is the project you mean (VITE_SUPABASE_URL points at it).`)
const pepper = readPepper(process.env.PIN_PEPPER, 'recover-gm')
if (!pepper) fail('Put PIN_PEPPER in this shell from your saved copy (see the top of this script).')
const digest = arg('pepper-sha256')?.trim().toLowerCase()
if (!digest || !/^[0-9a-f]{64}$/.test(digest)) fail('Give --pepper-sha256 <digest>: the SHA-256 `supabase secrets list` shows for PIN_PEPPER.')
if (createHash('sha256').update(pepper).digest('hex') !== digest) {
  fail("PIN_PEPPER doesn't match the digest Supabase holds. Nothing was changed: check your saved copy (no spaces or newline).")
}
const login = arg('login')
if (!login) fail('Name the general manager with --login <login> (the part before @groomersbay.test).')

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { data: gm, error: findError } = await db.from('staff').select('id, name, role, active').eq('login', login).maybeSingle()
if (findError) fail(`Could not read the staff list: ${findError.message}`)
if (!gm || gm.role !== 'gm' || !gm.active) fail(`${login} is not an active general manager.`)

// A PIN nobody else has, in either form (the same check manage-staff makes).
const pin = await uniquePin(async (candidate) => {
  const { data, error } = await db.rpc('pin_in_use', { p_password: await pinPassword(candidate, pepper), p_pin: legacyPin(candidate) })
  if (error) throw new Error(`check PIN is free: ${error.message}`)
  return data === true
})
const { error: setError } = await db.auth.admin.updateUserById(gm.id, { password: await pinPassword(pin, pepper), app_metadata: pinMark(pin) })
if (setError) fail(`Could not set the PIN: ${setError.message}`)
const { error: endError } = await db.rpc('end_sessions', { p_user: gm.id })
if (endError) console.error(`The PIN is set, but signing ${gm.name} out elsewhere failed: ${endError.message}`)
// In the staff history as their own PIN reset, the same row a Forgot PIN reset writes (pin_reset_use).
const { error: logError } = await db.from('task_log').insert({ staff_id: gm.id, action: 'pin_reset', target_staff_id: gm.id })
if (logError) console.error(`The PIN is set, but the history row failed: ${logError.message}`)
console.log(`New PIN for ${gm.name}: ${pin}`)
console.log('Shown once. Sign in with it, then reset everyone else on the Staff page.')
