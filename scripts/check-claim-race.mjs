// Proves on the LOCAL stack (never live) that claim_task and start_task re-check the caller after taking its row lock:
// session A turns a groomer off in an open transaction, session B's claim (or start) waits on that row, A commits, and
// B must then be refused with nothing changed. Needs the local stack running (`supabase start`) and Docker.
//   node scripts/check-claim-race.mjs
import { spawn, spawnSync } from 'node:child_process';

const DB = 'supabase_db_groomers-bay';
const G = 'f0000000-0000-4000-8000-0000000000a1';
const SALES = 'f0000000-0000-4000-8000-0000000000a2';
const ANY_TASK = 'f0000000-0000-4000-8000-0000000000b1';
const OWN_TASK = 'f0000000-0000-4000-8000-0000000000b2';

function psql(sql) {
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At'],
    { input: sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || `psql exited ${r.status}`);
  return r.stdout.trim();
}

function session(name) {
  const p = spawn('docker', ['exec', '-i', '-e', `PGAPPNAME=${name}`, DB, 'psql', '-U', 'postgres', '-X', '-q', '-At'],
    { stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((resolve) => p.on('close', () => resolve(err)));
  return { send: (sql) => p.stdin.write(sql + '\n'), end: () => { p.stdin.end(); return done; } };
}

async function waitFor(sql, what) {
  for (let i = 0; i < 100; i += 1) {
    if (psql(sql) === 't') return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

const cleanUp = `
  delete from public.task_log where staff_id in ('${G}', '${SALES}') or task_id in ('${ANY_TASK}', '${OWN_TASK}');
  delete from public.tasks where id in ('${ANY_TASK}', '${OWN_TASK}');
  delete from public.staff where id in ('${G}', '${SALES}');
  delete from auth.users where id in ('${G}', '${SALES}');`;

const setUp = `${cleanUp}
  insert into auth.users (id, email, created_at) values
    ('${G}', 'racegroomer@groomersbay.test', now()), ('${SALES}', 'racesales@groomersbay.test', now());
  insert into public.staff (id, login, name, role, rank) values
    ('${G}', 'racegroomer', 'Racer', 'groomer', 0), ('${SALES}', 'racesales', 'Racesales', 'sales', 1);
  insert into public.tasks (id, type, created_by, assigned_to, status) values
    ('${ANY_TASK}', 'Other', '${SALES}', null, 'queued'), ('${OWN_TASK}', 'Other', '${SALES}', '${G}', 'queued');`;

async function race(label, change, call, task) {
  psql(setUp);
  const a = session('race_a');
  const b = session('race_b');
  a.send(`begin; ${change};`);
  await waitFor(`select exists (select 1 from pg_stat_activity where application_name = 'race_a' and state = 'idle in transaction')`,
    'session A to hold the row');
  b.send(`begin; select set_config('request.jwt.claims', '{"sub":"${G}","role":"authenticated"}', true);
    set local role authenticated; select public.${call}('${task}'); commit;`);
  await waitFor(`select exists (select 1 from pg_stat_activity where application_name = 'race_b' and wait_event_type = 'Lock')`,
    'session B to wait on the row');
  a.send('commit;');
  await a.end();
  const bErr = await b.end();
  const row = psql(`select status || ',' || coalesce(assigned_to::text, 'any') from public.tasks where id = '${task}'`);
  const refused = bErr.includes('You are not allowed to do that.');
  const unchanged = row.startsWith('queued,');
  console.log(`${refused && unchanged ? 'PASS' : 'FAIL'}: ${label} (task ${row}; B said: ${bErr.trim().split('\n')[0] || 'nothing'})`);
  return refused && unchanged;
}

let ok = true;
try {
  ok = (await race('claim waits while the groomer is turned off', `update public.staff set active = false where id = '${G}'`,
    'claim_task', ANY_TASK)) && ok;
  ok = (await race('claim waits while the groomer is made sales', `update public.staff set role = 'sales', rank = 1 where id = '${G}'`,
    'claim_task', ANY_TASK)) && ok;
  ok = (await race('start waits while the groomer is turned off', `update public.staff set active = false where id = '${G}'`,
    'start_task', OWN_TASK)) && ok;
} finally {
  psql(cleanUp);
}
process.exit(ok ? 0 : 1);
