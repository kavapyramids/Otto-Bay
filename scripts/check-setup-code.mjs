// LOCAL STACK ONLY, never live. Proves Phase 24's setup codes end to end: manage-staff's setup_code and add, forgot-pin's
// setup, and pin-sign-in with the PIN that a setup code set (public.issue_setup_code, public.pin_reset_use and
// public.staff_not_set_up behind them).
// Needs, from the repo root:
//   supabase start
//   supabase functions serve --env-file <a scratch file outside the repo>
//     (that file holds Cloudflare's public always-pass Turnstile test secret as TURNSTILE_SECRET_KEY and a made-up
//     PIN_PEPPER of 32+ characters; no email secrets, so email stays off)
//   node --env-file=<the same scratch file> scripts/check-setup-code.mjs
//     (only for the made-up PIN_PEPPER, so it can show that even the right Auth password for a PIN gets no session)
// It reads the local URL and keys from `supabase status` and refuses anything that isn't 127.0.0.1 or localhost. It
// makes its own throwaway logins (first names, .test emails), never prints a key, a code or a PIN, and removes
// everything it made at the end. Optional: SERVE_LOG=<file holding the serve output> also checks that no code or PIN
// it used appears in the functions' logs.
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
// The functions' own code, so every hash, word and rule here is exactly the functions'.
import { isWeakPin, keyedHash, PIN_TAKEN, pinPassword, readSetupCode, setupCodeHash, TOO_MANY_TRIES, WEAK_PIN } from '../supabase/functions/_shared/guard.ts';
import { SETUP_WRONG } from '../supabase/functions/forgot-pin/logic.ts';
import { ADMIN_LOCKED } from '../supabase/functions/manage-staff/logic.ts';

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
const service = env.SERVICE_ROLE_KEY;
const anonKey = env.ANON_KEY;

const DB = 'supabase_db_groomers-bay';
function psql(sql) {
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At'],
    { input: sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || `psql exited ${r.status}`);
  return r.stdout.trim();
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, service, noSession);
const ROBOT = 'XXXX.DUMMY.TOKEN.XXXX';
const ipHash = (ip) => keyedHash(`ip:${ip}`, service);

// A fresh public-looking address (TEST-NET-3) per check, so one check's failed tries never reach another's limit.
const usedIps = [];
let nextIp = randomInt(1, 120);
const freshIp = () => { const ip = `203.0.113.${nextIp++}`; usedIps.push(ip); return ip; };

async function post(fn, body, { ip = freshIp(), bearer = anonKey } = {}) {
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${bearer}`, 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* compared as text */ }
  return { status: res.status, text, json };
}
const sameReply = (a, b) => a.status === b.status && a.text === b.text;
const isWrongCode = (r) => r.status === 400 && r.json?.error === SETUP_WRONG;
const setUp = (code, newPin, ip) => post('forgot-pin', { action: 'setup', code, newPin, captchaToken: ROBOT }, { ip });
const signIn = (pin, ip) => post('pin-sign-in', { pin, captchaToken: ROBOT }, { ip });

let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  if (ok) passed += 1; else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` (${detail})` : ''}`);
}

// Staff names take letters only, so the run's tag is letters.
const tag = Array.from({ length: 6 }, () => 'abcdefghijklmnopqrstuvwxyz'[randomInt(0, 26)]).join('');
const made = [];
const secrets = []; // every code and PIN used, only to check the serve log for them
async function makeLogin(name, role, rank) {
  const first = name.toLowerCase();
  const authEmail = `${first}${tag}@groomersbay.test`;
  // No password, as manage-staff's add makes one: Auth gives it a random bcrypt password and no PIN mark.
  const { data, error } = await admin.auth.admin.createUser({ email: authEmail, email_confirm: true });
  if (error || !data.user) throw new Error(`could not make ${name} (${error?.code ?? 'no user'})`);
  const id = data.user.id;
  made.push(id);
  psql(`insert into public.staff (id, login, name, role, rank) values ('${id}', '${first}${tag}', '${name} ${tag}', '${role}', ${rank});`);
  return { id, name, authEmail };
}

/** A session made the way the PIN functions make one: an admin one-time link, swapped for a session. */
async function signInWith(tokenHash) {
  const c = createClient(url, anonKey, noSession);
  const { data, error } = await c.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error || !data.session) throw new Error(`verifyOtp (${error?.code ?? error?.status ?? 'no session'})`);
  return { client: c, token: data.session.access_token };
}
async function sessionFor(login) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: login.authEmail });
  if (error) throw new Error(`generateLink (${error.code ?? error.status})`);
  return signInWith(data.properties.hashed_token);
}

/** A random 8-number PIN that isn't weak and wasn't used in this run. */
function newGoodPin() {
  for (;;) {
    const pin = String(randomInt(0, 10 ** 8)).padStart(8, '0');
    if (!isWeakPin(pin) && !secrets.includes(pin)) { secrets.push(pin); return pin; }
  }
}
/** A valid-looking setup code that is nobody's (a fresh random one). */
const SYMBOLS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomCode = () => Array.from({ length: 8 }, () => SYMBOLS[randomInt(0, SYMBOLS.length)]).join('').replace(/^(.{4})/, '$1-');

const notSetUp = async (asClient) => {
  const { data, error } = await asClient.rpc('staff_not_set_up');
  if (error) throw new Error(`staff_not_set_up (${error.code})`);
  return new Set(data);
};
const logRows = (actor, target, action) => Number(psql(
  `select count(*) from public.task_log where staff_id = '${actor}' and target_staff_id = '${target}' and action = '${action}'`));
const tokenRows = (id) => Number(psql(`select count(*) from private.pin_reset_tokens where staff_id = '${id}'`));
const tries = async (ip) => Number(psql(`select count(*) from private.pin_tries where ip_hash = '${await ipHash(ip)}'`));
const hasPinMark = (id) => psql(`select coalesce(raw_app_meta_data ->> 'pin_hmac' = 'true', false) and encrypted_password like '$2%' from auth.users where id = '${id}'`) === 't';

async function issue(managerToken, staffId) {
  const r = await post('manage-staff', { action: 'setup_code', staffId }, { bearer: managerToken });
  if (r.json?.code) secrets.push(r.json.code);
  return r;
}

/** Auth's own password sign-in, straight to GoTrue (never through the PIN functions). */
async function authPasswordSignIn(email, password) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anonKey }, body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, session: Boolean(json?.access_token), code: json?.error_code ?? json?.code ?? '' };
}

try {
  const mia = await makeLogin('Mia', 'manager', 2);
  const gina = await makeLogin('Gina', 'gm', 3);
  const kay = await makeLogin('Kay', 'admin', 4);
  const rosa = await makeLogin('Rosa', 'groomer', 0);
  const fay = await makeLogin('Fay', 'groomer', 0);
  const tom = await makeLogin('Tom', 'groomer', 0);
  const max = await makeLogin('Max', 'groomer', 0);
  // The test admin keeps a PIN mark, as create-admin.mjs leaves the real one; the manager and the gm too, as if set up.
  psql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"pin_hmac":true}'::jsonb where id in ('${kay.id}', '${mia.id}', '${gina.id}');`);
  const miaS = await sessionFor(mia);
  const ginaS = await sessionFor(gina);

  // 1. A login made with no password counts as Not set up.
  const before = await notSetUp(miaS.client);
  check(before.has(rosa.id) && before.has(fay.id) && !before.has(kay.id) && !before.has(mia.id),
    'a login made with no password (Auth\'s random one, no PIN mark) shows as Not set up; the admin never does');

  // 2. The manager gives Rosa a code.
  const issued = await issue(miaS.token, rosa.id);
  const code = issued.json?.code;
  check(issued.status === 200 && typeof code === 'string' && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code) && readSetupCode(code) !== null,
    'setup_code gives the manager a code shaped XXXX-XXXX', `HTTP ${issued.status}`);
  check(Object.keys(issued.json ?? {}).join() === 'code', 'the reply holds the code and nothing else');
  check(logRows(mia.id, rosa.id, 'setup_code') === 1 && logRows(mia.id, rosa.id, 'pin_reset') === 0,
    "logged as Mia's setup_code for Rosa (she had no PIN), not a PIN reset");
  check(psql(`select token_hash from private.pin_reset_tokens where staff_id = '${rosa.id}'`) === await setupCodeHash(code, service),
    'the database holds only the keyed hash of the code');
  check(psql(`select count(*) from private.pin_reset_tokens where token_hash = '${code}' or token_hash = '${readSetupCode(code)}'`) === '0',
    'and never the code itself');

  // 3. The robot check.
  const noRobot = await post('forgot-pin', { action: 'setup', code, newPin: newGoodPin() });
  check(noRobot.status === 400 && /robot check/.test(noRobot.json?.error ?? '') && tokenRows(rosa.id) === 1,
    'setup refuses without a robot-check token, and the code stays', `HTTP ${noRobot.status}`);

  // 4. A wrong code is refused and counted.
  const wrongIp = freshIp();
  const wrong = await setUp(randomCode(), newGoodPin(), wrongIp);
  check(isWrongCode(wrong), 'a wrong code gets the one wrong-code reply', `HTTP ${wrong.status}`);
  check(await tries(wrongIp) === 1, 'and counts as one wrong try for the address');

  // 5. A weak PIN is refused before the code is used.
  const weakIp = freshIp();
  const weak = await setUp(code, '19991225', weakIp);
  check(weak.status === 400 && weak.json?.error === WEAK_PIN && tokenRows(rosa.id) === 1 && await tries(weakIp) === 0,
    'a weak PIN (a date) is refused with the weak-PIN words, the code stays and no try is counted', `HTTP ${weak.status}`);
  const short = await setUp(code, '482139', freshIp());
  check(short.status === 400 && tokenRows(rosa.id) === 1, 'so is a 6-number PIN', `HTTP ${short.status}`);

  // 6. The right code and a good PIN set the PIN.
  const rosaPin = newGoodPin();
  const ok = await setUp(code, rosaPin, freshIp());
  check(ok.status === 200 && ok.text === '{}', 'the right code and a good PIN set her PIN (the reply is empty)', `HTTP ${ok.status}`);
  check(hasPinMark(rosa.id) && !(await notSetUp(miaS.client)).has(rosa.id), 'she now has a PIN and is no longer Not set up');
  check(logRows(rosa.id, rosa.id, 'pin_reset') === 1 && tokenRows(rosa.id) === 0, 'her own reset is logged and the code is gone');

  // 7. Single use.
  const again = await setUp(code, newGoodPin(), freshIp());
  check(isWrongCode(again) && sameReply(again, wrong), 'the same code a second time gets exactly the wrong-code reply', `HTTP ${again.status}`);

  // 8. She signs in with the PIN through pin-sign-in.
  const signed = await signIn(rosaPin, freshIp());
  check(signed.status === 200 && typeof signed.json?.token_hash === 'string', 'pin-sign-in with her new PIN gives a one-time link', `HTTP ${signed.status}`);
  let rosaS = null;
  try { rosaS = await signInWith(signed.json?.token_hash); } catch (e) { console.log(`  (${e.message})`); }
  const { data: who } = rosaS ? await rosaS.client.auth.getUser() : { data: null };
  check(who?.user?.id === rosa.id, 'and the link signs her in as Rosa');

  // 9. Auth's own password sign-in still gives her no session.
  const raw = await authPasswordSignIn(rosa.authEmail, rosaPin);
  check(raw.status === 400 && !raw.session, "Auth's own password sign-in with her PIN fails", `HTTP ${raw.status} ${raw.code}`);
  const derived = await authPasswordSignIn(rosa.authEmail, await pinPassword(rosaPin, pepper));
  check(derived.status !== 200 && !derived.session, 'even the derived password gets no session (the access-token hook refuses it)',
    `HTTP ${derived.status} ${derived.code}`);

  // 10. A 6-number PIN no longer signs in, and isn't counted.
  const sixIp = freshIp();
  const six = await signIn(rosaPin.slice(0, 6), sixIp);
  check(six.status === 400 && six.json?.code === 'invalid_credentials' && await tries(sixIp) === 0,
    'a 6-number PIN gets the wrong-PIN reply and is not counted as a try', `HTTP ${six.status}`);

  // 11. An expired code.
  const fayCode = (await issue(miaS.token, fay.id)).json?.code;
  psql(`update private.pin_reset_tokens set expires_at = now() - interval '1 second' where staff_id = '${fay.id}'`);
  const expired = await setUp(fayCode, newGoodPin(), freshIp());
  check(isWrongCode(expired) && sameReply(expired, wrong), 'a code past its 30 minutes gets exactly the wrong-code reply', `HTTP ${expired.status}`);

  // 12. A login turned off after its code was made (the code row kept, to test pin_reset_use itself).
  const tomCode = (await issue(miaS.token, tom.id)).json?.code;
  psql(`update public.staff set active = false where id = '${tom.id}'`);
  const off = await setUp(tomCode, newGoodPin(), freshIp());
  check(isWrongCode(off) && sameReply(off, wrong) && !hasPinMark(tom.id), 'a code for a turned-off login gets exactly the wrong-code reply', `HTTP ${off.status}`);
  const offIssue = await issue(miaS.token, tom.id);
  check(offIssue.status === 400 && offIssue.json?.error === 'Only an active login can get a setup code.', 'and a turned-off login gets no new code', `HTTP ${offIssue.status}`);

  // 13. Nobody issues for the admin or for themselves; a manager not for the general manager.
  for (const [label, token] of [['a manager', miaS.token], ['the general manager', ginaS.token]]) {
    const r = await issue(token, kay.id);
    check(r.status === 400 && r.json?.error === ADMIN_LOCKED && !('code' in (r.json ?? {})), `${label} gets no code for the admin`, `HTTP ${r.status}`);
  }
  const self = await issue(miaS.token, mia.id);
  check(self.status === 400 && self.json?.error === 'Use Change PIN on your Profile.', 'a manager gets no code for herself', `HTTP ${self.status}`);
  const up = await issue(miaS.token, gina.id);
  check(up.status === 400 && up.json?.error === 'Only a general manager can give a manager a setup code.', 'nor for the general manager', `HTTP ${up.status}`);
  check(tokenRows(kay.id) + tokenRows(mia.id) + tokenRows(gina.id) === 0 && hasPinMark(kay.id) && hasPinMark(mia.id) && hasPinMark(gina.id),
    'those refusals stored no code and cleared no PIN');
  // A code forced in for the admin still can't be used, and gets the same reply.
  const forced = randomCode();
  psql(`insert into private.pin_reset_tokens (token_hash, staff_id, email_hash, expires_at) values
    ('${await setupCodeHash(forced, service)}', '${kay.id}', 'staff:${kay.id}', now() + interval '30 minutes');`);
  const adminTry = await setUp(forced, newGoodPin(), freshIp());
  check(isWrongCode(adminTry) && sameReply(adminTry, wrong) && hasPinMark(kay.id), "a code forced in for the admin gets exactly the wrong-code reply; the admin's PIN stays",
    `HTTP ${adminTry.status}`);

  // 14. A Forgot PIN email request can't void a live setup code (its row has no address, so any request is "another address").
  const maxCode = (await issue(miaS.token, max.id)).json?.code;
  const maxWork = `max.work${tag}@groomersbay.test`;
  psql(`insert into public.staff_emails (staff_id, work_email) values ('${max.id}', '${maxWork}')`);
  const asked = await admin.rpc('pin_reset_request', {
    p_email: maxWork, p_email_hash: await keyedHash(`email:${maxWork}`, service), p_ip_hash: await ipHash(freshIp()), p_ip_unknown: false,
    p_token_hash: 'f'.repeat(64),
  });
  check(asked.data?.[0]?.outcome === 'none' && tokenRows(max.id) === 1, 'a Forgot PIN email request sends nothing while a setup code is live, and the code stays',
    `outcome ${asked.data?.[0]?.outcome ?? asked.error?.code}`);

  // 15. Three taken PINs use a code up (Rosa's PIN is taken).
  const takenIp = freshIp();
  const t1 = await setUp(maxCode, rosaPin, takenIp);
  const t2 = await setUp(maxCode, rosaPin, takenIp);
  const t3 = await setUp(maxCode, rosaPin, takenIp);
  check(t1.json?.error === PIN_TAKEN && t2.json?.error === PIN_TAKEN && isWrongCode(t3) && tokenRows(max.id) === 0,
    "someone else's PIN is refused twice as taken, and the third try uses the code up", [t1, t2, t3].map((r) => `HTTP ${r.status}`).join(', '));
  const late = await setUp(maxCode, newGoodPin(), freshIp());
  check(isWrongCode(late) && !hasPinMark(max.id), 'the code then gets the wrong-code reply even with a good PIN');

  // 16. The right code twice at once sets a PIN once.
  const maxCode2 = (await issue(miaS.token, max.id)).json?.code;
  check(logRows(mia.id, max.id, 'setup_code') === 2, "both of Max's codes are logged as setup codes (he never had a PIN)");
  const twice = await Promise.all([freshIp(), freshIp()].map((ip) => setUp(maxCode2, newGoodPin(), ip)));
  check(twice.filter((r) => r.status === 200).length === 1 && twice.filter(isWrongCode).length === 1,
    'the right code used twice at once works exactly once', twice.map((r) => `HTTP ${r.status}`).join(', '));

  // 17. The sixth wrong code from one address in 15 minutes is "too many".
  const guessIp = freshIp();
  const guesses = [];
  for (let i = 0; i < 6; i += 1) guesses.push(await setUp(randomCode(), newGoodPin(), guessIp));
  check(guesses.slice(0, 5).every(isWrongCode) && guesses[5].status === 429 && guesses[5].json?.error === TOO_MANY_TRIES,
    'five wrong codes from one address each get the wrong-code reply; the sixth is too many', guesses.map((r) => r.status).join(', '));

  // 18. Adding a person gives their first code straight away, and they show as Not set up.
  const newName = `Quinn ${tag}`;
  const added = await post('manage-staff', { action: 'add', name: newName, role: 'groomer' }, { bearer: miaS.token });
  if (added.json?.code) secrets.push(added.json.code);
  const quinnId = psql(`select id from public.staff where name = '${newName}'`);
  if (quinnId) made.push(quinnId);
  check(added.status === 200 && Object.keys(added.json ?? {}).join() === 'code' && readSetupCode(added.json.code) !== null,
    'add replies with the new person\'s setup code and nothing else', `HTTP ${added.status}`);
  check(Boolean(quinnId) && (await notSetUp(miaS.client)).has(quinnId), 'the new person shows as Not set up');
  check(Boolean(quinnId) && logRows(mia.id, quinnId, 'staff_added') === 1 && logRows(mia.id, quinnId, 'setup_code') === 1 && logRows(mia.id, quinnId, 'pin_reset') === 0,
    'logged as staff_added and setup_code, never a PIN reset');
  check(Boolean(quinnId) && psql(`select encrypted_password from auth.users where id = '${quinnId}'`) === '', 'their Auth password is empty');
  const quinnPin = newGoodPin();
  const quinnSet = await setUp(added.json?.code, quinnPin, freshIp());
  const quinnIn = await signIn(quinnPin, freshIp());
  check(quinnSet.status === 200 && quinnIn.status === 200, 'they set a PIN with that code and sign in with it', `HTTP ${quinnSet.status}, ${quinnIn.status}`);

  // 19. A code for someone who has a PIN is logged as a PIN reset, and their PIN stops working at once.
  // A sign-in link pin-sign-in made for her before the reset, not yet used, must not work after it.
  const pending = await signIn(rosaPin, freshIp());
  check(pending.status === 200 && typeof pending.json?.token_hash === 'string', 'before the reset, her PIN gives a one-time link (left unused)', `HTTP ${pending.status}`);
  const reset = await issue(miaS.token, rosa.id);
  check(reset.status === 200 && logRows(mia.id, rosa.id, 'pin_reset') === 1, "a code for Rosa now that she has a PIN is logged as Mia's pin_reset");
  const oldPin = await signIn(rosaPin, freshIp());
  check(oldPin.status === 400 && (await notSetUp(miaS.client)).has(rosa.id), 'her old PIN stops working and she is Not set up again', `HTTP ${oldPin.status}`);
  const { error: endedError } = await rosaS.client.from('staff').select('id').eq('id', rosa.id).single();
  check(Boolean(endedError), 'and her signed-in session is ended');
  let pendingWorked = true;
  try { await signInWith(pending.json?.token_hash); } catch { pendingWorked = false; }
  check(!pendingWorked && psql(`select count(*) from auth.one_time_tokens where user_id = '${rosa.id}'`) === '0',
    'the sign-in link made before the reset no longer signs her in');

  // 20. Two codes for one person at the same moment leave exactly one usable code (the advisory lock).
  for (let round = 1; round <= 5; round += 1) {
    const pair = await Promise.all([issue(miaS.token, fay.id), issue(miaS.token, fay.id)]);
    const rows = tokenRows(fay.id);
    const uses = [];
    for (const r of pair) uses.push(await setUp(r.json?.code, newGoodPin(), freshIp()));
    check(pair.every((r) => r.status === 200) && rows === 1 && uses.filter((u) => u.status === 200).length === 1 && uses.filter(isWrongCode).length === 1,
      `round ${round}: two codes issued at once leave one stored code, and exactly one of the two works`,
      `HTTP ${pair.map((r) => r.status).join(', ')}; ${rows} stored; uses ${uses.map((u) => u.status).join(', ')}`);
  }

  // 21. The serve log never holds a code or a PIN.
  if (process.env.SERVE_LOG) {
    const log = readFileSync(process.env.SERVE_LOG, 'utf8');
    const leaks = secrets.filter((s) => s && (log.includes(s) || log.includes(readSetupCode(s) ?? '\u0000')));
    check(leaks.length === 0, `the functions' log holds none of the ${secrets.length} codes and PINs used`, `${log.length} characters read`);
  } else {
    console.log('SKIP: the functions\' log check (set SERVE_LOG to the serve output file)');
  }
} catch (e) {
  failed += 1;
  console.log(`FAIL: stopped early (${e instanceof Error ? e.message : 'error'})`);
} finally {
  const ipHashes = await Promise.all(usedIps.map(ipHash));
  const list = (xs) => xs.map((x) => `'${x}'`).join(', ') || "''";
  psql(`delete from private.pin_tries where ip_hash in (${list(ipHashes)});
    delete from private.pin_reset_requests where ip_hash in (${list(ipHashes)});
    delete from private.pin_ok where staff_id in (${list(made)});
    delete from private.pin_reset_tokens where staff_id in (${list(made)});
    delete from public.task_log where staff_id in (${list(made)}) or target_staff_id in (${list(made)});
    delete from auth.users where id in (${list(made)});`);
  const left = psql(`select count(*) from auth.users where id in (${list(made)})`);
  console.log(`Clean-up: ${made.length} test logins removed${left === '0' ? '' : ` (${left} left!)`}.`);
}
console.log(`${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
