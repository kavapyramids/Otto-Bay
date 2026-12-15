// For a full reset only (e.g. after a database reset): creates (or puts back) one Supabase Auth login per seed staff
// member, and the matching public.staff rows. It gives nobody a PIN or a password and writes no PIN file: every login it
// makes counts as "Not set up" (no password of their own; its Auth password is a random one nobody knows, without the
// pin_hmac and pin_short marks, so it has no PIN either). The KP admin signs in (scripts/create-admin.mjs); work emails
// go on the Staff page, then each person gets a temporary password there (Make temporary password) or from
// scripts/issue-passwords.mjs and chooses their own at the first-time step. Day-to-day staff changes happen on the Staff page.
// A login that is turned off (public.staff.active false) is left exactly as it is: not turned back on, not renamed.
// This script doesn't make work emails either: add those on the Staff page.
// Run from the project folder, naming the project it is meant for (the first part of its Supabase URL, or `local` for
// the local stack), so it can't run against the wrong one by accident:
//
//   node --env-file=.env.local scripts/create-logins.mjs --project <project ref>
//
// Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (a secret: .env.local only, never VITE_-prefixed).
// Running it again puts every active sample login back to Not set up.

import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { STAFF } from '../src/data/seed.ts'

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.')
  process.exit(1)
}

// The project this URL is: its first label (<ref>.supabase.co), or `local` for 127.0.0.1 and localhost.
const host = new URL(url).hostname
const target = host === '127.0.0.1' || host === 'localhost' ? 'local' : host.split('.')[0]
const asked = process.argv[process.argv.indexOf('--project') + 1]
if (!process.argv.includes('--project') || asked !== target) {
  console.error(`This resets staff logins. Run it with --project ${target} if that is the project you mean (VITE_SUPABASE_URL points at it).`)
  process.exit(1)
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const email = (id) => `${id}@groomersbay.test` // the placeholder login address, as manage-staff makes it
// A password nobody knows or keeps: it only stops an old PIN from still working. No mark, so the login is Not set up.
const throwaway = () => randomBytes(32).toString('base64url')

const { data: list, error: listError } = await db.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw listError
const existing = new Map(list.users.map((u) => [u.email, u]))
const { data: staffRows, error: staffListError } = await db.from('staff').select('id, active')
if (staffListError) throw staffListError
const turnedOff = new Set(staffRows.filter((s) => !s.active).map((s) => s.id))

for (const person of STAFF) {
  const found = existing.get(email(person.id))
  if (found && turnedOff.has(found.id)) {
    console.log(`Skipped ${person.name} (turned off)`)
    continue
  }
  const { data, error } = found
    ? await db.auth.admin.updateUserById(found.id, { password: throwaway(), email_confirm: true, ban_duration: 'none', app_metadata: { pin_hmac: null, pin_short: null } })
    : await db.auth.admin.createUser({ email: email(person.id), email_confirm: true, user_metadata: { name: person.name } })
  if (error) throw new Error(`${person.name}: ${error.message}`)

  const { error: staffError } = await db
    .from('staff')
    .upsert({ id: data.user.id, login: person.id, name: person.name, role: person.role, rank: person.rank, active: true })
  if (staffError) throw new Error(`${person.name} staff row: ${staffError.message}`)

  console.log(`${found ? 'Reset' : 'Created'} ${person.name}`)
}

console.log('Done. Nobody has a PIN or a password: sign in as the admin, add work emails and make temporary passwords on the Staff page.')
