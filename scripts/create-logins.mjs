// For a full reset only (e.g. after a database reset): creates (or resets) one Supabase Auth login per
// seed staff member, with a fresh random 8-number PIN each, and the matching public.staff rows.
// Day-to-day staff changes (adding people, turning logins off, new PINs) happen on the Staff page.
// A login that is turned off (public.staff.active false) is left exactly as it is: not turned back on, not renamed, no
// new PIN. This script doesn't make work emails either: add those on the Staff page.
// It sets each Auth password to the raw PIN: the old form, from before PIN_PEPPER. Those sign in only while
// LEGACY_RAW_PINS is on in supabase/functions/_shared/guard.ts (pin-sign-in then switches each login to the derived
// password at its first sign-in), so Tracy and RJ should reset everyone on the Staff page straight after. Once
// LEGACY_RAW_PINS is off, logins made here can't sign in at all: set a general manager's derived password with the
// service role (see the PIN_PEPPER recovery in CLAUDE.md) and reset PINs from the Staff page instead.
// It clears the derived-password marks (app_metadata pin_hmac and pin_short) on a login it resets, so check-live.mjs
// counts it as a raw-PIN login again.
// Run from the project folder, naming the project it is meant for (the first part of its Supabase URL, or `local` for
// the local stack), so it can't run against the wrong one by accident:
//
//   node --env-file=.env.local scripts/create-logins.mjs --project <project ref>
//
// Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (a secret: .env.local only, never VITE_-prefixed).
// The PINs go only into docs/demo-logins.local.md, which git ignores. This script never prints them.
// Running it again gives everyone new PINs.

import { createClient } from '@supabase/supabase-js'
import { randomInt } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { STAFF } from '../src/data/seed.ts'

const OUT = 'docs/demo-logins.local.md'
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
const email = (id) => `${id}@groomersbay.test` // same as loginEmail() in src/data/backend.ts
const newPin = () => String(randomInt(0, 100_000_000)).padStart(8, '0')

const { data: list, error: listError } = await db.auth.admin.listUsers({ perPage: 1000 })
if (listError) throw listError
const existing = new Map(list.users.map((u) => [u.email, u]))
const { data: staffRows, error: staffListError } = await db.from('staff').select('id, active')
if (staffListError) throw staffListError
const turnedOff = new Set(staffRows.filter((s) => !s.active).map((s) => s.id))

const rows = []
for (const person of STAFF) {
  const found = existing.get(email(person.id))
  if (found && turnedOff.has(found.id)) {
    console.log(`Skipped ${person.name} (turned off)`)
    continue
  }
  const pin = newPin()
  const { data, error } = found
    ? await db.auth.admin.updateUserById(found.id, { password: pin, email_confirm: true, ban_duration: 'none', app_metadata: { pin_hmac: null, pin_short: null } })
    : await db.auth.admin.createUser({ email: email(person.id), password: pin, email_confirm: true, user_metadata: { name: person.name } })
  if (error) throw new Error(`${person.name}: ${error.message}`)

  const { error: staffError } = await db
    .from('staff')
    .upsert({ id: data.user.id, login: person.id, name: person.name, role: person.role, rank: person.rank, active: true })
  if (staffError) throw new Error(`${person.name} staff row: ${staffError.message}`)

  rows.push(`| ${person.name} | ${person.role} | ${email(person.id)} | ${pin} |`)
  console.log(`${found ? 'Reset' : 'Created'} ${person.name}`)
}

writeFileSync(
  OUT,
  [
    '# Groomers Bay demo logins (private: git ignores this file)',
    '',
    `Made ${new Date().toISOString()} by scripts/create-logins.mjs. Running the script again gives everyone new PINs.`,
    'Sign in by entering the PIN on its own (the sign-in screen shows no names; demo mode still has them). The emails are placeholders on the reserved .test domain.',
    '',
    '| Name | Role | Login | PIN |',
    '|---|---|---|---|',
    ...rows,
    '',
  ].join('\n'),
  { mode: 0o600 },
)
console.log(`Done. PINs are in ${OUT}.`)
