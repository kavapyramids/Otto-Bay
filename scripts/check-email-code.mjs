// LOCAL STACK ONLY, never live. Proves the emailed sign-in code end to end: the forgot-pin actions send_code and
// code_sign_in, and public.sign_in_code_request / public.sign_in_code_use behind them. Since Phase 34 also the reset
// code (forgot-pin reset_password, public.password_reset_request / password_reset_use) and the own work email change
// (public.email_change_request / email_change_confirm, called as manage-staff calls them; manage-staff itself refuses
// while email is off, so it isn't served here).
// Needs, from the repo root:
//   supabase start
//   supabase functions serve forgot-pin --env-file <a scratch file outside the repo>
//     (that file holds Cloudflare's public always-pass Turnstile test secret as TURNSTILE_SECRET_KEY and a made-up
//     PIN_PEPPER of 32+ characters; no email secrets, so email stays off)
//   node scripts/check-email-code.mjs
// It reads the local URL and keys from `supabase status` and refuses anything that isn't 127.0.0.1 or localhost. It
// makes its own throwaway logins (first names, .test emails), makes a fresh random code each run, never prints a key
// or a code, and removes everything it made at the end.
// Email is off locally, so send_code answers { status: 'not_set_up' } before the database: the "same reply for a
// known and an unknown email" check is made at the HTTP level (both not_set_up) and at the RPC level (both counted
// once, 'send' and 'none', which the function turns into one reply).
// While it runs it adds a temporary check (tries <= 3) to private.sign_in_codes, so a wrong try that pushed a code past 3
// would fail loudly; it is dropped at the end.
import { spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
// The function's own code, so every hash here is made exactly as forgot-pin makes it.
import { keyedHash } from '../supabase/functions/_shared/guard.ts';
import { CODE_LENGTH, CODE_WRONG } from '../supabase/functions/forgot-pin/logic.ts';
import { codeKey, emailChangeAddrKey, emailChangeKey } from '../supabase/functions/_shared/codes.ts';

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
const anon = createClient(url, anonKey, noSession);

const FN = `${url}/functions/v1/forgot-pin`;
// Cloudflare's published dummy token: it passes only against the always-pass test secret the function is served with.
const ROBOT = 'XXXX.DUMMY.TOKEN.XXXX';
const emailHash = (email) => keyedHash(`email:${email}`, service);
const ipHash = (ip) => keyedHash(`ip:${ip}`, service);
const codeHash = (email, code) => keyedHash(codeKey('sign_in', email, code), service);
const resetHash = (email, code) => keyedHash(codeKey('reset', email, code), service);
const newCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
const otherCode = (code) => String((Number(code) + 1) % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');

// A fresh public-looking address (TEST-NET-3) per check, so one check's failed tries never reach another's limit.
const usedIps = [];
let nextIp = randomInt(1, 200);
const freshIp = () => { const ip = `203.0.113.${nextIp++}`; usedIps.push(ip); return ip; };

async function call(body, ip) {
  const res = await fetch(FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'cf-connecting-ip': ip },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* compared as text */ }
  return { status: res.status, text, json };
}
const sameReply = (a, b) => a.status === b.status && a.text === b.text;
const isWrongCode = (r) => r.status === 400 && r.json?.error === CODE_WRONG && !('token_hash' in (r.json ?? {}));

let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  if (ok) passed += 1; else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` (${detail})` : ''}`);
}

const tag = randomBytes(3).toString('hex');
const made = [];
async function makeLogin(name, role, rank, active = true) {
  const first = name.toLowerCase();
  const authEmail = `${first}-${tag}@groomersbay.test`;
  const { data, error } = await admin.auth.admin.createUser({ email: authEmail, email_confirm: true });
  if (error || !data.user) throw new Error(`could not make ${name} (${error?.code ?? 'no user'})`);
  const id = data.user.id;
  made.push(id);
  const work = `${first}.work-${tag}@groomersbay.test`;
  psql(`insert into public.staff (id, login, name, role, rank, active) values ('${id}', '${first}${tag}', '${name}', '${role}', ${rank}, ${active});
    insert into public.staff_emails (staff_id, work_email) values ('${id}', '${work}');`);
  return { id, name, authEmail, work };
}

async function signInWith(tokenHash) {
  const c = createClient(url, anonKey, noSession);
  const { error } = await c.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) throw new Error(`verifyOtp (${error.code ?? error.status})`);
  return c;
}

/** A session made the way the PIN functions make one: an admin one-time link, swapped for a session. */
async function sessionFor(login) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: login.authEmail });
  if (error) throw new Error(`generateLink (${error.code ?? error.status})`);
  return signInWith(data.properties.hashed_token);
}

/** The session is this groomer's and reads the board (staff rows only show to a live staff session). */
async function readsBoardAs(c, login) {
  const { data: who } = await c.auth.getUser();
  const staff = await c.from('staff').select('id, role').eq('id', login.id);
  const tasks = await c.from('tasks').select('id').limit(1);
  return who?.user?.id === login.id && !staff.error && staff.data?.length === 1 && staff.data[0].role === 'groomer' && !tasks.error;
}

async function requestCode(email, ip, code) {
  const { data, error } = await admin.rpc('sign_in_code_request', {
    p_email: email, p_email_hash: await emailHash(email), p_ip_hash: await ipHash(ip), p_ip_unknown: false,
    p_code_hash: await codeHash(email, code),
  });
  if (error) throw new Error(`sign_in_code_request (${error.code})`);
  return data?.[0];
}

async function requestReset(email, ip, code) {
  const { data, error } = await admin.rpc('password_reset_request', {
    p_email: email, p_email_hash: await emailHash(email), p_ip_hash: await ipHash(ip), p_ip_unknown: false,
    p_code_hash: await resetHash(email, code),
  });
  if (error) throw new Error(`password_reset_request (${error.code})`);
  return data?.[0];
}

const codeLogRows = (login) => Number(psql(
  `select count(*) from public.task_log where action = 'code_sign_in' and staff_id = '${login.id}' and target_staff_id = '${login.id}'`));
const codeRows = (login) => Number(psql(`select count(*) from private.sign_in_codes where staff_id = '${login.id}'`));
const requestRows = async (email) =>
  Number(psql(`select count(*) from private.pin_reset_requests where email_hash = '${await emailHash(email)}'`));

const unknownEmail = `nobody-${tag}@groomersbay.test`;
try {
  const jess = await makeLogin('Jess', 'groomer', 0);
  const charlie = await makeLogin('Charlie', 'groomer', 0);
  const kay = await makeLogin('Kay', 'admin', 4);
  const tom = await makeLogin('Tom', 'groomer', 0, false);
  const rosa = await makeLogin('Rosa', 'groomer', 0);
  psql('alter table private.sign_in_codes add constraint proof_tries_max check (tries <= 3);');
  const before = await sessionFor(jess);
  check(await readsBoardAs(before, jess), 'setup: Jess has a session from before the code sign-in');

  // 1. The robot check.
  const noRobotSend = await call({ action: 'send_code', email: jess.work }, freshIp());
  check(noRobotSend.status === 400 && /robot check/.test(noRobotSend.json?.error ?? ''), 'send_code refuses without a robot-check token', `HTTP ${noRobotSend.status}`);
  const noRobotUse = await call({ action: 'code_sign_in', email: jess.work, code: newCode() }, freshIp());
  check(noRobotUse.status === 400 && /robot check/.test(noRobotUse.json?.error ?? ''), 'code_sign_in refuses without a robot-check token', `HTTP ${noRobotUse.status}`);

  // 2. Neither function is callable by anon or a signed-in person.
  const rows = codeRows(jess);
  const reqArgs = { p_email: jess.work, p_email_hash: 'x', p_ip_hash: 'x', p_ip_unknown: false, p_code_hash: 'x' };
  const useArgs = { p_email: jess.work, p_email_hash: 'x', p_code_hash: 'x', p_ip_hash: 'x', p_ip_unknown: false };
  for (const [who, client] of [['anon', anon], ['authenticated', before]]) {
    for (const [fn, args] of [['sign_in_code_request', reqArgs], ['sign_in_code_use', useArgs]]) {
      const { error } = await client.rpc(fn, args);
      check(Boolean(error), `${who} cannot call ${fn}`, error ? `refused: ${error.code}` : 'it ran');
    }
  }
  check(codeRows(jess) === rows, 'those calls stored nothing');

  // 3. A code that was never asked for gets the wrong-code reply (compared with a real wrong code below).
  const neverAsked = await call({ action: 'code_sign_in', email: charlie.work, code: newCode(), captchaToken: ROBOT }, freshIp());

  // 4. End to end for Jess.
  const code = newCode();
  const asked = await requestCode(jess.work, freshIp(), code);
  check(asked?.outcome === 'send' && asked.email === jess.work, 'sign_in_code_request sends Jess a code', `outcome ${asked?.outcome}`);
  const signInIp = freshIp();
  const used = await call({ action: 'code_sign_in', email: jess.work, code, captchaToken: ROBOT }, signInIp);
  check(used.status === 200 && typeof used.json?.token_hash === 'string', 'code_sign_in with the right code gives a one-time link', `HTTP ${used.status}`);
  let after = null;
  try { after = await signInWith(used.json?.token_hash); } catch (e) { console.log(`  (${e.message})`); }
  check(Boolean(after), 'verifyOtp swaps that link for a session');
  check(Boolean(after) && (await readsBoardAs(after, jess)), 'the new session reads the board as Jess');
  check(await readsBoardAs(before, jess), "Jess's earlier session still works after the code sign-in");
  check(codeRows(jess) === 0, 'the used code is gone');
  check(codeLogRows(jess) === 1, "the code sign-in is in the history as Jess's own code_sign_in row");
  check(psql(`select count(*) from private.pin_ok where staff_id = '${jess.id}'`) === '0',
    "a code sign-in doesn't make the address trusted (no pin_ok row)");

  // 5. Single use.
  const again = await call({ action: 'code_sign_in', email: jess.work, code, captchaToken: ROBOT }, signInIp);
  check(isWrongCode(again), 'the same code a second time gets the wrong-code reply', `HTTP ${again.status}`);
  check(sameReply(neverAsked, again), 'a code never asked for gets exactly the wrong-code reply', `HTTP ${neverAsked.status}`);

  // 6. Three wrong tries kill the code.
  const code2 = newCode();
  const asked2 = await requestCode(jess.work, freshIp(), code2);
  check(asked2?.outcome === 'send', 'a second code for Jess is sent', `outcome ${asked2?.outcome}`);
  const guessIp = freshIp();
  let allWrong = true;
  for (let i = 0; i < 3; i += 1) {
    const r = await call({ action: 'code_sign_in', email: jess.work, code: otherCode(code2), captchaToken: ROBOT }, guessIp);
    allWrong = allWrong && isWrongCode(r);
  }
  check(allWrong, 'three wrong codes each get the wrong-code reply');
  check(codeRows(jess) === 0, 'the third wrong try deletes the code');
  const late = await call({ action: 'code_sign_in', email: jess.work, code: code2, captchaToken: ROBOT }, guessIp);
  check(isWrongCode(late), 'the right code after three wrong tries gets the wrong-code reply', `HTTP ${late.status}`);

  // 7 and 8. The admin and a turned-off login, both with a work email: never sent a code, never signed in by one.
  for (const [label, login] of [['the admin', kay], ['a turned-off login', tom]]) {
    const r = await requestCode(login.work, freshIp(), newCode());
    check(r?.outcome === 'none' && r.email === null && codeRows(login) === 0, `${label} is never sent a code`, `outcome ${r?.outcome}`);
    const forced = newCode();
    psql(`insert into private.sign_in_codes (staff_id, code_hash, email_hash, ip_hash, expires_at) values
      ('${login.id}', '${await codeHash(login.work, forced)}', '${await emailHash(login.work)}', '${await ipHash(freshIp())}', now() + interval '10 minutes');`);
    const tried = await call({ action: 'code_sign_in', email: login.work, code: forced, captchaToken: ROBOT }, freshIp());
    check(isWrongCode(tried) && sameReply(tried, again), `${label} with a code forced in still can't sign in by code`, `HTTP ${tried.status}`);
  }

  // 9. send_code says the same for a known and an unknown email.
  const known = await call({ action: 'send_code', email: charlie.work, captchaToken: ROBOT }, freshIp());
  const unknown = await call({ action: 'send_code', email: unknownEmail, captchaToken: ROBOT }, freshIp());
  check(sameReply(known, unknown) && known.status === 200, 'send_code: same HTTP status and body for a known and an unknown email',
    `HTTP ${known.status}, status ${known.json?.status}${known.json?.status === 'not_set_up' ? ': email is off locally, so it stops before the database' : ''}`);
  const knownRpc = await requestCode(charlie.work, freshIp(), newCode());
  const unknownRpc = await requestCode(unknownEmail, freshIp(), newCode());
  check(knownRpc?.outcome === 'send' && unknownRpc?.outcome === 'none' && unknownRpc.email === null,
    'RPC: a known email is sent a code and an unknown one is not (the function gives both the one reply)',
    `${knownRpc?.outcome} / ${unknownRpc?.outcome}`);
  check((await requestRows(charlie.work)) === 1 && (await requestRows(unknownEmail)) === 1,
    'RPC: each is counted once against the shared request budget');

  // 10. At the same moment: the right code twice gives one sign-in; five wrong tries leave a dead code, never past 3.
  const code3 = newCode();
  check((await requestCode(rosa.work, freshIp(), code3))?.outcome === 'send', 'Rosa is sent a code');
  const twice = await Promise.all([freshIp(), freshIp()].map((ip) =>
    call({ action: 'code_sign_in', email: rosa.work, code: code3, captchaToken: ROBOT }, ip)));
  const wins = twice.filter((r) => r.status === 200 && typeof r.json?.token_hash === 'string').length;
  check(wins === 1 && twice.filter(isWrongCode).length === 1, 'the right code used twice at once signs in exactly once',
    twice.map((r) => `HTTP ${r.status}`).join(', '));
  check(codeLogRows(rosa) === 1 && codeRows(rosa) === 0, 'one history row, and the code is gone');

  const code4 = newCode();
  check((await requestCode(rosa.work, freshIp(), code4))?.outcome === 'send', 'Rosa is sent another code');
  const burst = await Promise.all([1, 2, 3, 4, 5].map(() =>
    call({ action: 'code_sign_in', email: rosa.work, code: otherCode(code4), captchaToken: ROBOT }, freshIp())));
  check(burst.every(isWrongCode), 'five wrong codes at once from five addresses each get the wrong-code reply (tries never passed 3)',
    burst.map((r) => `HTTP ${r.status}`).join(', '));
  check(codeRows(rosa) === 0, 'the code is dead after them');
  const afterBurst = await call({ action: 'code_sign_in', email: rosa.work, code: code4, captchaToken: ROBOT }, freshIp());
  check(isWrongCode(afterBurst) && codeLogRows(rosa) === 1, 'the right code then gets the wrong-code reply', `HTTP ${afterBurst.status}`);

  // 11. Forgot password (Phase 34): a reset code changes the password, keeps the PIN, ends every session, signs in.
  // Section 9 left Charlie a live sign-in code asked from another address, which blocks a new one: let it run out.
  psql(`update private.sign_in_codes set expires_at = now() - interval '1 second' where staff_id = '${charlie.id}';`);
  const resetCode = newCode();
  const resetAsked = await requestReset(charlie.work, freshIp(), resetCode);
  check(resetAsked?.outcome === 'send', 'Charlie is sent a reset code', `outcome ${resetAsked?.outcome}`);
  const charlieBefore = await sessionFor(charlie);
  const authBefore = psql(`select encrypted_password from auth.users where id = '${charlie.id}'`);
  const asSignIn = await call({ action: 'code_sign_in', email: charlie.work, code: resetCode, captchaToken: ROBOT }, freshIp());
  check(isWrongCode(asSignIn), 'a reset code never signs in', `HTTP ${asSignIn.status}`);
  const weak = await call({ action: 'reset_password', email: charlie.work, code: resetCode, newPassword: '12345678', captchaToken: ROBOT }, freshIp());
  check(weak.status === 400 && weak.json?.error !== CODE_WRONG, 'a new password that breaks the rules is refused before the code is tried', `HTTP ${weak.status}`);
  const done = await call({ action: 'reset_password', email: charlie.work, code: resetCode, newPassword: `harbour-${tag}-lights`, captchaToken: ROBOT }, freshIp());
  check(done.status === 200 && typeof done.json?.token_hash === 'string', 'reset_password with the right code gives a one-time link', `HTTP ${done.status}`);
  let afterReset = null;
  try { afterReset = await signInWith(done.json?.token_hash); } catch (e) { console.log(`  (${e.message})`); }
  check(Boolean(afterReset) && (await readsBoardAs(afterReset, charlie)), 'that link signs Charlie in');
  check(!(await readsBoardAs(charlieBefore, charlie)), "Charlie's earlier session ended");
  check(psql(`select count(*) from private.staff_passwords where staff_id = '${charlie.id}' and not temporary`) === '1', 'he has a password of his own');
  check(psql(`select encrypted_password from auth.users where id = '${charlie.id}'`) === authBefore, 'his PIN (the Auth password) is unchanged');
  check(codeRows(charlie) === 0, 'the reset code is used up');
  check(psql(`select count(*) from public.task_log where action = 'password_reset' and staff_id = '${charlie.id}' and target_staff_id = '${charlie.id}'`) === '1',
    "the reset is in the history as Charlie's own password_reset row");
  const signInCode = newCode();
  check((await requestCode(charlie.work, freshIp(), signInCode))?.outcome === 'send', 'Charlie is sent a sign-in code');
  const scReset = await call({ action: 'reset_password', email: charlie.work, code: signInCode, newPassword: `other-${tag}-lights`, captchaToken: ROBOT }, freshIp());
  check(isWrongCode(scReset), 'a sign-in code never resets a password', `HTTP ${scReset.status}`);
  const kayReset = await requestReset(kay.work, freshIp(), newCode());
  check(kayReset?.outcome === 'none' && kayReset.email === null, 'the admin is never sent a reset code', `outcome ${kayReset?.outcome}`);

  // 12. Own work email (Phase 34), called as manage-staff calls it.
  const secret = `proof-secret-${tag}`;
  psql(`insert into private.staff_passwords (staff_id, hash, temporary) values ('${rosa.id}', extensions.crypt('${secret}', extensions.gen_salt('bf', 4)), false)
    on conflict (staff_id) do update set hash = excluded.hash, temporary = false;`);
  const newWork = `rosa.new-${tag}@groomersbay.test`;
  const changeCode = newCode();
  // The functions check the session themselves (a session ended since manage-staff looked can't ask or confirm).
  const rosaClient = await sessionFor(rosa);
  const rosaToken = (await rosaClient.auth.getSession()).data.session?.access_token ?? '';
  const rosaSession = JSON.parse(Buffer.from(rosaToken.split('.')[1] ?? '', 'base64url').toString() || '{}').session_id ?? null;
  const ask = async (email, code, pw = secret, session = rosaSession) => {
    const { data, error } = await admin.rpc('email_change_request', {
      p_staff: rosa.id, p_session: session, p_secret: pw, p_new_email: email, p_email_hash: await keyedHash(emailChangeAddrKey(email), service),
      p_code_hash: await keyedHash(emailChangeKey(rosa.id, code), service), p_ip_hash: await ipHash(freshIp()), p_ip_unknown: false,
    });
    if (error) throw new Error(`email_change_request (${error.code})`);
    return data?.[0];
  };
  const confirm = async (code, session = rosaSession) => {
    const { data, error } = await admin.rpc('email_change_confirm', {
      p_staff: rosa.id, p_session: session, p_code_hash: await keyedHash(emailChangeKey(rosa.id, code), service),
      p_ip_hash: await ipHash(freshIp()), p_ip_unknown: false,
    });
    if (error) throw new Error(`email_change_confirm (${error.code})`);
    return data?.[0];
  };
  for (const [who, client] of [['anon', anon], ['authenticated', before]]) {
    const { error } = await client.rpc('email_change_confirm', { p_staff: rosa.id, p_session: null, p_code_hash: 'x', p_ip_hash: 'x', p_ip_unknown: false });
    check(Boolean(error), `${who} cannot call email_change_confirm`, error ? `refused: ${error.code}` : 'it ran');
  }
  check((await ask(newWork, changeCode, secret, null))?.outcome === 'wrong', 'no live session is refused');
  check((await ask(newWork, changeCode, 'wrong'))?.outcome === 'wrong', 'a wrong current password is refused');
  check((await ask(charlie.work, newCode()))?.outcome === 'taken', "someone else's address is 'taken' (the function's reply is the same as for a send)");
  check((await ask(newWork, changeCode))?.outcome === 'send', 'with the right password a code goes to the new address');
  check((await confirm(otherCode(changeCode)))?.outcome === 'wrong', 'a wrong code is wrong');
  check((await confirm(changeCode, null))?.outcome === 'wrong', 'the right code with no live session is refused');
  const changed = await confirm(changeCode);
  check(changed?.outcome === 'ok' && changed.old_email === rosa.work && changed.new_email === newWork, 'the right code changes her work email');
  check(psql(`select work_email || ' ' || (self_set_at is not null) from public.staff_emails where staff_id = '${rosa.id}'`) === `${newWork} true`,
    'the new address is stored and held for 24 hours');
  check((await requestCode(newWork, freshIp(), newCode()))?.outcome === 'none', 'no sign-in code to the new address for 24 hours');
} catch (e) {
  failed += 1;
  console.log(`FAIL: stopped early (${e instanceof Error ? e.message : 'error'})`);
} finally {
  psql('alter table private.sign_in_codes drop constraint if exists proof_tries_max;');
  const ipHashes = await Promise.all(usedIps.map(ipHash));
  const emailHashes = await Promise.all(
    [...['jess', 'charlie', 'kay', 'tom', 'rosa'].map((n) => `${n}.work-${tag}@groomersbay.test`), `rosa.new-${tag}@groomersbay.test`, unknownEmail].map(emailHash));
  const list = (xs) => xs.map((x) => `'${x}'`).join(', ') || "''";
  psql(`delete from private.pin_tries where ip_hash in (${list(ipHashes)});
    delete from private.pin_reset_requests where ip_hash in (${list(ipHashes)}) or email_hash in (${list(emailHashes)})
      or ip_hash in (${list(made.map((id) => `email_change:${id}`))});
    delete from public.task_log where staff_id in (${list(made)}) or target_staff_id in (${list(made)});
    delete from auth.users where id in (${list(made)});`);
  const left = psql(`select count(*) from auth.users where id in (${list(made)})`);
  console.log(`Clean-up: ${made.length} test logins removed${left === '0' ? '' : ` (${left} left!)`}.`);
}
console.log(`${passed} passed, ${failed} failed.`);
process.exit(failed ? 1 : 0);
