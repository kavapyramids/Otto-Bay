// LOCAL STACK ONLY, never live. Proves Phase 24's clearing block (docs/handoffs/phase-24.md, live step 8) by running the
// exact text in the handoff, with its read-only checks (steps 7 and 9), against throwaway logins:
//   - left with v_expected null, or with a wrong count, it raises and changes nothing (a clean rollback);
//   - with the right count, every non-admin PIN, session, sign-in link and code is gone, they read Not set up and their
//     PINs no longer sign in, and the admin still signs in through pin-sign-in.
// It clears EVERY non-admin login on the stack it runs on, so it refuses unless the stack has no staff but its own.
// Needs, from the repo root (as scripts/check-setup-code.mjs):
//   supabase start
//   supabase functions serve --env-file <a scratch file outside the repo>
//   node --env-file=<the same scratch file> scripts/check-clear-pins.mjs
// It reads the local URL and keys from `supabase status`, refuses anything that isn't 127.0.0.1 or localhost, never
// prints a key or a PIN, and removes everything it made at the end.
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { isWeakPin, keyedHash, pinMark, pinPassword } from '../supabase/functions/_shared/guard.ts';

const status = spawnSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
if (status.status !== 0) {
  console.error('Could not read `supabase status`. Is the local stack running?');
  process.exit(1);
}
const env = Object.fromEntries(
  status.stdout.split('\n').map((l) => /^([A-Z_]+)="?(.*?)"?\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const url = env.API_URL ?? '';
const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
if (!['127.0.0.1', 'localhost'].includes(host) || !env.SERVICE_ROLE_KEY || !env.ANON_KEY) {
  console.error('Refusing: this proof runs only against the local stack (127.0.0.1 or localhost).');
  process.exit(1);
}
const pepper = process.env.PIN_PEPPER?.trim() ?? '';
if (pepper.length < 32) {
  console.error('Run it with node --env-file=<the scratch file the functions are served with> (its made-up PIN_PEPPER).');
  process.exit(1);
}
const anonKey = env.ANON_KEY;

const DB = 'supabase_db_groomers-bay';
/** Runs SQL as the local superuser. Returns { ok, out, err } so a raised exception can be checked. */
function sql(text) {
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At', '-F', '|'],
    { input: text, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
}
const psql = (text) => {
  const r = sql(text);
  if (!r.ok) throw new Error(r.err || 'psql failed');
  return r.out;
};

/** The SQL in the first ```sql fence after the given marker in the handoff. */
const handoff = readFileSync(new URL('../docs/handoffs/phase-24.md', import.meta.url), 'utf8');
function fenceAfter(marker) {
  const from = handoff.indexOf(marker);
  const m = from < 0 ? null : /```sql\n([\s\S]*?)```/.exec(handoff.slice(from));
  if (!m) throw new Error(`no SQL after ${marker} in the handoff`);
  return m[1];
}
const BLOCK = fenceAfter('<!-- clear-pins-block -->');
const COUNTS = fenceAfter('<!-- onboarding-counts -->');
const AFTER = fenceAfter('<!-- after-clearing -->');
const NULL_LINE = 'v_expected constant integer := null;';
if (!BLOCK.includes(NULL_LINE)) throw new Error('the block no longer has its v_expected line');
const blockWith = (n) => BLOCK.replace(NULL_LINE, `v_expected constant integer := ${n};`);

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, env.SERVICE_ROLE_KEY, noSession);
const ROBOT = 'XXXX.DUMMY.TOKEN.XXXX';
const usedIps = [];
let nextIp = randomInt(1, 120);
const freshIp = () => { const ip = `198.51.100.${nextIp++}`; usedIps.push(ip); return ip; };
async function signIn(pin) {
  const res = await fetch(`${url}/functions/v1/pin-sign-in`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'cf-connecting-ip': freshIp() },
    body: JSON.stringify({ pin, captchaToken: ROBOT }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, tokenHash: json?.token_hash ?? null };
}
async function linkWorks(tokenHash) {
  const c = createClient(url, anonKey, noSession);
  const { data, error } = await c.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  return !error && Boolean(data.session);
}

let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  if (ok) passed += 1; else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` (${detail})` : ''}`);
}

const tag = Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[randomInt(0, 26)]).join('');
const made = [];
const pins = [];
function goodPin() {
  for (;;) {
    const pin = String(randomInt(0, 10 ** 8)).padStart(8, '0');
    if (!isWeakPin(pin) && !pins.includes(pin)) { pins.push(pin); return pin; }
  }
}
/** A login with a PIN set the way the PIN functions and create-admin.mjs set one. */
async function makeLogin(name, role, rank) {
  const first = name.toLowerCase();
  const pin = goodPin();
  const { data, error } = await admin.auth.admin.createUser({
    email: `${first}${tag}@groomersbay.test`, email_confirm: true, password: await pinPassword(pin, pepper), app_metadata: pinMark(pin),
  });
  if (error || !data.user) throw new Error(`could not make ${name} (${error?.code ?? 'no user'})`);
  made.push(data.user.id);
  psql(`insert into public.staff (id, login, name, role, rank) values ('${data.user.id}', '${first}${tag}', '${name} ${tag}', '${role}', ${rank});`);
  return { id: data.user.id, pin };
}

/** Everything the block touches, for the non-admin logins, as one line to compare before and after. */
const snapshot = () => psql(`select
  (select string_agg(u.id || ':' || u.encrypted_password || ':' || coalesce(u.raw_app_meta_data ->> 'pin_hmac', '-'), ',' order by u.id)
     from auth.users u join public.staff s on s.id = u.id where s.role <> 'admin'),
  (select count(*) from auth.sessions x join public.staff s on s.id = x.user_id where s.role <> 'admin'),
  (select count(*) from auth.one_time_tokens o join public.staff s on s.id = o.user_id where s.role <> 'admin'),
  (select count(*) from private.pin_reset_tokens t join public.staff s on s.id = t.staff_id where s.role <> 'admin'),
  (select count(*) from private.sign_in_codes c join public.staff s on s.id = c.staff_id where s.role <> 'admin');`);

try {
  if (psql('select count(*) from public.staff') !== '0') {
    throw new Error('the stack has staff already; run this on a fresh `supabase db reset --local`');
  }
  const kay = await makeLogin('Kay', 'admin', 4);
  const gina = await makeLogin('Gina', 'gm', 3);
  const rosa = await makeLogin('Rosa', 'groomer', 0);
  const sam = await makeLogin('Sam', 'sales', 1);
  psql(`update public.staff set active = false where id = '${sam.id}';`); // a turned-off login is cleared too

  // Before: each non-admin has a live session, Rosa an unused sign-in link, a reset link and an emailed code.
  const ginaIn = await signIn(gina.pin);
  check(ginaIn.status === 200 && await linkWorks(ginaIn.tokenHash), 'before: Gina signs in with her PIN (a live session)');
  const rosaIn = await signIn(rosa.pin);
  const rosaPending = await signIn(rosa.pin); // replaces the first link; left unused
  check(rosaIn.status === 200 && rosaPending.status === 200 && rosaPending.tokenHash, 'before: Rosa has an unused one-time sign-in link');
  psql(`insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at)
          values ('${'c'.repeat(64)}', '${rosa.id}', 'staff:${rosa.id}', now() + interval '30 minutes');
        insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at)
          values ('${rosa.id}', 'clear-proof', 'eh', 'ip', now() + interval '10 minutes');`);

  // Step 7: the counts, as Karlos reads them.
  const rows = psql(COUNTS).split('\n').map((l) => l.split('|'));
  const adminRow = rows.find((r) => r[0] === 'admin');
  const nonAdminTotal = rows.filter((r) => r[0] !== 'admin').reduce((n, r) => n + Number(r[1]), 0);
  check(adminRow?.slice(1).join() === '1,1,0,0,0' && nonAdminTotal === 3,
    "step 7's counts: one admin with a PIN, not short, marked; 3 non-admin logins", `admin ${adminRow?.slice(1).join(' ')}; non-admin total ${nonAdminTotal}`);
  const before = snapshot();

  // The guard: left null, and a wrong count, both refuse and change nothing.
  const asIs = sql(BLOCK);
  check(!asIs.ok && /Type the non-admin total/.test(asIs.err) && snapshot() === before, 'left with v_expected null, the block refuses and changes nothing');
  const wrong = sql(blockWith(nonAdminTotal + 1));
  check(!wrong.ok && /There are 3 non-admin logins now, not 4/.test(wrong.err) && snapshot() === before, 'with a wrong count, it refuses and changes nothing');
  // A trip after the update has run (a second admin with a PIN) rolls the update back too.
  const extra = await makeLogin('Ada', 'admin', 4);
  const late = sql(blockWith(nonAdminTotal));
  check(!late.ok && /2 admin logins have a PIN, not 1/.test(late.err) && snapshot() === before,
    'a check that fails after the update (two admins with a PIN) rolls the whole block back: nothing changed', late.err.split('\n')[0]);
  psql(`delete from public.staff where id = '${extra.id}'; delete from auth.users where id = '${extra.id}';`);
  made.splice(made.indexOf(extra.id), 1);

  // The real run.
  const run = sql(blockWith(nonAdminTotal));
  check(run.ok, 'with the right count, the block runs', run.err.split('\n')[0]);

  // Step 9's check.
  const after = psql(AFTER);
  check(after === '0|1|0|0|0|0', "step 9's check: no non-admin PIN, one admin PIN, no non-admin sessions, tokens, links or codes", after);
  for (const [name, who] of [['Gina', gina], ['Rosa', rosa]]) {
    const r = await signIn(who.pin);
    check(r.status === 400, `${name}'s old PIN no longer signs in`, `HTTP ${r.status}`);
  }
  check(!(await linkWorks(rosaPending.tokenHash)), "Rosa's unused sign-in link from before no longer works");
  const notSetUp = psql(`select count(*) from public.staff s join auth.users u on u.id = s.id
                          where s.role <> 'admin' and not private.has_pin(u.encrypted_password, u.raw_app_meta_data)`);
  check(notSetUp === '3', 'all three (the turned-off login too) read Not set up');
  const kayIn = await signIn(kay.pin);
  check(kayIn.status === 200 && await linkWorks(kayIn.tokenHash), 'the admin still signs in with her PIN through pin-sign-in');
} catch (e) {
  failed += 1;
  console.log(`FAIL: stopped early (${e instanceof Error ? e.message : 'error'})`);
} finally {
  const list = made.map((x) => `'${x}'`).join(', ') || "''";
  const ips = (await Promise.all(usedIps.map((ip) => keyedHash(`ip:${ip}`, env.SERVICE_ROLE_KEY)))).map((x) => `'${x}'`).join(', ') || "''";
  psql(`delete from private.pin_ok where staff_id in (${list});
    delete from private.pin_reset_tokens where staff_id in (${list});
    delete from private.sign_in_codes where staff_id in (${list});
    delete from public.task_log where staff_id in (${list}) or target_staff_id in (${list});
    delete from public.staff where id in (${list});
    delete from auth.users where id in (${list});
    delete from private.pin_tries where ip_hash in (${ips});`);
  console.log(`Clean-up: ${made.length} test logins removed.`);
}
console.log(`${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
