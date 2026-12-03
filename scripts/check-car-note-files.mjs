// LOCAL STACK ONLY, never live. Proves the car-note file guard (supabase/migrations/20261207000100_car_note_file_guard.sql)
// against the real local Storage API, through supabase-js: plain uploads, signed upload links, upserts, copies and moves,
// fired one at a time and all at once. Needs, from the repo root:
//   supabase start
//   node scripts/check-car-note-files.mjs
// It reads the local URL and keys from `supabase status` and refuses anything that isn't 127.0.0.1 or localhost. It makes
// its own throwaway logins (first names, .test emails) and a made-up rego, never prints a key, and removes everything it
// made at the end, even when a step fails or it is stopped with Ctrl-C (the same clean-up runs).
// Part B drops the guard for a moment (as the local superuser) to show what gets through without it, then puts it back
// exactly as it was before the run (its definition is read from the database first). Job photos are run through the same
// flow without and with the guard, including copies and moves between job-photos and a throwaway bucket.
// Car notes have no switch since 20261212000000_remove_switches.sql: they are on whenever the guard and the bucket are.
// Since 20261213000000_note_photos_later.sql anyone who may write notes adds photos to any note, at any time: at most 3
// listed a note, and each person at most 2 unlisted files of today (yard time) in a note's folder. Part C races two people listing the third
// photo on a note at the same moment, and shows exactly 3 end up listed.
// Re-run this after any Storage upgrade before relying on the guard: it leans on how Storage writes its rows.
// Last proved 4 Dec 2026 (46 of 46, with photos from anyone, the today-only leftover block and the race in Part C) on Supabase CLI 3.5.0, which starts Storage v1.103.0 and Postgres 17.12.0.006. It was
// first written against CLI 2.122.0 (Storage v1.84.19, Postgres 17.11.0.006).
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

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
const DB = 'supabase_db_groomers-bay';
const BUCKET = 'car-note-photos';
const JOBS = 'job-photos';

// Once clean-up has started (Ctrl-C), nothing else may touch the database.
let stopping = false;
function psqlAs(user, sql, force = false) {
  if (stopping && !force) throw new Error('stopping');
  const r = spawnSync('docker', ['exec', '-i', DB, 'psql', '-U', user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-At'],
    { input: sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || `psql exited ${r.status}`);
  return r.stdout.trim();
}
const psql = (sql) => psqlAs('postgres', sql);

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, env.SERVICE_ROLE_KEY, noSession);

let n = 0;
let passed = 0;
let failed = 0;
function check(ok, label, detail = '') {
  n += 1;
  if (ok) passed += 1; else failed += 1;
  console.log(`${n}. ${ok ? 'PASS' : 'FAIL'}: ${label}${detail ? ` (${detail})` : ''}`);
}
const seen = [];
// What gets through without the guard: reported, not counted as a pass or a fail.
function note(through, label, detail = '') {
  n += 1;
  seen.push(through);
  console.log(`${n}. ${through ? 'GOT THROUGH' : 'STOPPED ANYWAY'} without the guard: ${label}${detail ? ` (${detail})` : ''}`);
}

const tag = randomBytes(3).toString('hex');
const rego = `ZQ${tag.slice(0, 4).toUpperCase()}`;
// A throwaway bucket (no policies) for job photos to be copied and moved out of and back into, by the service role.
const OTHER = `zz-proof-${tag}`;
let otherMade = false;
const made = [];
async function makeLogin(name, role, rank) {
  const first = name.toLowerCase();
  const { data, error } = await admin.auth.admin.createUser({ email: `${first}-${tag}@groomersbay.test`, email_confirm: true });
  if (error || !data.user) throw new Error(`could not make ${name} (${error?.code ?? 'no user'})`);
  made.push(data.user.id);
  psql(`insert into public.staff (id, login, name, role, rank) values ('${data.user.id}', '${first}${tag}', '${name}', '${role}', ${rank});`);
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: `${first}-${tag}@groomersbay.test` });
  if (linkError) throw new Error(`generateLink (${linkError.code ?? linkError.status})`);
  const c = createClient(url, env.ANON_KEY, noSession);
  const { error: otpError } = await c.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
  if (otpError) throw new Error(`verifyOtp (${otpError.code ?? otpError.status})`);
  return { id: data.user.id, name, c };
}

const jpeg = (size = 2048, fill = 1) => {
  const b = Buffer.alloc(size, fill);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff;
  return new Blob([b], { type: 'image/jpeg' });
};
const opts = { contentType: 'image/jpeg' };
const filesIn = (folder) => Number(psql(`select count(*) from storage.objects where bucket_id = '${BUCKET}' and name like '${folder}/%'`));
const todayFor = (who) => Number(psql(`select count(*) from storage.objects where bucket_id = '${BUCKET}'
  and coalesce(owner_id, owner::text) = '${who.id}' and created_at >= (private.yard_today()::timestamp at time zone 'Pacific/Auckland')`));
const guardPresent = () => psql(`select count(*) from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'`) === '1';

async function addNote(who, body) {
  const { data, error } = await who.c.rpc('add_car_note', { p_rego: rego, p_body: body });
  if (error) throw new Error(`add_car_note (${error.message})`);
  return data;
}
const fileName = (note) => `${note}/${randomUUID()}.jpg`;
const upload = (who, name, blob = jpeg(), upsert = false) => who.c.storage.from(BUCKET).upload(name, blob, { ...opts, upsert });
async function mint(who, name, upsert = false) {
  const { data, error } = await who.c.storage.from(BUCKET).createSignedUploadUrl(name, { upsert });
  if (error) throw new Error(`createSignedUploadUrl (${error.message})`);
  return data.token;
}
const sendWithLink = (who, name, token, blob = jpeg()) => who.c.storage.from(BUCKET).uploadToSignedUrl(name, token, blob, opts);
// Removes a folder's files (service role), so a Part B attempt doesn't use up the next one's daily allowance.
async function clearFolder(folder) {
  const names = psql(`select name from storage.objects where bucket_id = '${BUCKET}' and name like '${folder}/%'`).split('\n').filter(Boolean);
  if (names.length) await admin.storage.from(BUCKET).remove(names);
}
async function download(who, name) {
  const { data, error } = await who.c.storage.from(BUCKET).download(name);
  if (error) return null;
  return Buffer.from(await data.arrayBuffer());
}

// A finished job for the groomer, made by the sales login, as the job-photo policy needs.
function doneTask(groomer, sales) {
  const task = randomUUID();
  psql(`insert into public.tasks (id, type, created_by, assigned_to, status, finished_at)
        values ('${task}', 'Other', '${sales.id}', '${groomer.id}', 'done', now());`);
  return task;
}

// The job-photo flow (unchanged by the guard): returns one line describing every outcome, compared before and after.
async function jobPhotoFlow(groomer, sales, manager) {
  const task = doneTask(groomer, sales);
  const name = `${task}/${randomUUID()}.jpg`;
  const out = [];
  const jobs = (who) => who.c.storage.from(JOBS);
  out.push(`upload:${(await jobs(groomer).upload(name, jpeg(4096, 7), opts)).error ? 'refused' : 'ok'}`);
  out.push(`attach:${(await groomer.c.rpc('add_task_photo', { p_task: task, p_path: name })).error ? 'refused' : 'ok'}`);
  const listed = await jobs(sales).list(task);
  out.push(`list:${listed.data?.length ?? 'error'}`);
  const got = await jobs(sales).download(name);
  out.push(`download:${got.error ? 'error' : Buffer.from(await got.data.arrayBuffer()).length}`);
  out.push(`overwrite:${(await jobs(groomer).upload(name, jpeg(4096, 8), { ...opts, upsert: true })).error ? 'refused' : 'ok'}`);
  out.push(`salesUpload:${(await jobs(sales).upload(`${task}/${randomUUID()}.jpg`, jpeg(), opts)).error ? 'refused' : 'ok'}`);
  const second = `${task}/${randomUUID()}.jpg`;
  const link = await jobs(groomer).createSignedUploadUrl(second);
  out.push(`signedUpload:${link.error ? 'mint refused' : (await jobs(groomer).uploadToSignedUrl(second, link.data.token, jpeg(), opts)).error ? 'refused' : 'ok'}`);
  // Copies and moves between job-photos and another bucket, both ways (the service role, as the Storage service would).
  const third = `${task}/${randomUUID()}.jpg`;
  out.push(`third:${(await jobs(groomer).upload(third, jpeg(), opts)).error ? 'refused' : 'ok'}`);
  const result = (r) => (r.error ? 'refused' : 'ok');
  out.push(`copyOut:${result(await admin.storage.from(JOBS).copy(third, `c/${third}`, { destinationBucket: OTHER }))}`);
  out.push(`moveOut:${result(await admin.storage.from(JOBS).move(third, `m/${third}`, { destinationBucket: OTHER }))}`);
  out.push(`copyIn:${result(await admin.storage.from(OTHER).copy(`c/${third}`, `${task}/${randomUUID()}.jpg`, { destinationBucket: JOBS }))}`);
  out.push(`moveIn:${result(await admin.storage.from(OTHER).move(`m/${third}`, third, { destinationBucket: JOBS }))}`);
  out.push(`otherLeft:${(await admin.storage.from(OTHER).list(`c/${task}`)).data?.length ?? 'error'}`);
  out.push(`groomerDelete:${(await jobs(groomer).remove([name])).data?.length ?? 'error'}`);
  out.push(`managerDelete:${(await jobs(manager).remove([name, second])).data?.length ?? 'error'}`);
  out.push(`listAfter:${(await jobs(sales).list(task)).data?.length ?? 'error'}`);
  return out.join(' ');
}

let carNotesOnDef = null;
let swapped = false;
// The guard as it was before the run, put back after Part B (and by the clean-up if a step fails in between).
let guardSql = null;

// Puts everything back: car_notes_on, the guard, and every login, file, note, job, car and bucket this run made. Runs once, at the end or on Ctrl-C, and nothing else touches the database after it starts.
let cleaning = null;
function cleanUp() {
  stopping = true;
  cleaning ??= (async () => {
    const sql = (q) => psqlAs('postgres', q, true);
    const guardBack = () => sql(`select count(*) from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'car_note_file_guard'`) === '1';
    try {
      if (swapped && carNotesOnDef) sql(carNotesOnDef);
      if (!guardBack() && guardSql) {
        psqlAs('supabase_admin', 'drop function if exists private.car_note_file_guard();', true);
        sql(guardSql);
      }
    } catch (e) {
      failed += 1;
      console.log(`FAIL: could not put the guard back (${e instanceof Error ? e.message.split('\n')[0] : 'error'})`);
    }
    try {
      const list = made.map((x) => `'${x}'`).join(', ') || "''";
      const leftovers = sql(`select bucket_id || '|' || name from storage.objects where coalesce(owner_id, owner::text) in (${list})
        or name like any (select t.id::text || '/%' from public.tasks t where t.created_by in (${list}))
        or name like any (select c.id::text || '/%' from public.car_notes c where c.created_by in (${list}))
        or bucket_id = '${OTHER}'`).split('\n').filter(Boolean);
      for (const bucket of [BUCKET, JOBS, OTHER]) {
        const names = leftovers.filter((l) => l.startsWith(`${bucket}|`)).map((l) => l.slice(bucket.length + 1));
        if (names.length) await admin.storage.from(bucket).remove(names);
      }
      if (otherMade) await admin.storage.deleteBucket(OTHER);
      sql(`delete from public.car_notes where created_by in (${list});
        delete from public.task_photos where uploaded_by in (${list});
        delete from public.task_log where staff_id in (${list});
        delete from public.tasks where created_by in (${list});
        delete from public.cars where rego = '${rego}';
        delete from auth.users where id in (${list});`);
      const left = sql(`select count(*) from storage.objects where coalesce(owner_id, owner::text) in (${list}) or bucket_id = '${OTHER}'`);
      const bucketLeft = sql(`select count(*) from storage.buckets where id = '${OTHER}'`);
      console.log(`Clean-up: ${made.length} test logins and their files removed${left === '0' ? '' : ` (${left} files left!)`};`
        + ` throwaway bucket ${bucketLeft === '0' ? 'removed' : 'LEFT'}; guard ${guardBack() ? 'in place' : 'MISSING'}.`);
    } catch (e) {
      failed += 1;
      console.log(`FAIL: clean-up (${e instanceof Error ? e.message.split('\n')[0] : 'error'})`);
    }
  })();
  return cleaning;
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`Stopped (${signal}): cleaning up.`);
    cleanUp().finally(() => process.exit(130));
  });
}

try {
  const jess = await makeLogin('Jess', 'groomer', 0);
  const kim = await makeLogin('Kim', 'groomer', 0);
  const sam = await makeLogin('Sam', 'sales', 1);
  const mia = await makeLogin('Mia', 'manager', 2);
  const lou = await makeLogin('Lou', 'groomer', 0);
  psql(`insert into public.cars (rego, make, colour) values ('${rego}', 'Toyota', 'Silver');`);
  const otherBucket = await admin.storage.createBucket(OTHER, { public: false });
  if (otherBucket.error) throw new Error(`createBucket (${otherBucket.error.message})`);
  otherMade = true;
  check(guardPresent(), 'setup: the guard trigger is in place (from the migrations)');
  guardSql = `begin;
${psql(`select pg_get_functiondef('private.car_note_file_guard()'::regprocedure);`)};
revoke execute on function private.car_note_file_guard() from public, anon, authenticated, service_role;
create trigger car_note_file_guard before insert or update on storage.objects
  for each row execute function private.car_note_file_guard();
commit;`;

  // ---- Part B: without the guard (dropped as the local superuser) ----------------------------------------------------
  psqlAs('supabase_admin', 'drop trigger car_note_file_guard on storage.objects; drop function private.car_note_file_guard();');
  check(!guardPresent(), 'B: the guard is dropped for this part');
  const enabledNoGuard = await jess.c.rpc('car_notes_enabled');
  check(enabledNoGuard.data === false, 'B: with no guard, car_notes_enabled() is false', `got ${enabledNoGuard.data}`);
  const sealedNote = psql(`insert into public.car_notes (rego, body, created_by) values ('${rego}', 'Sealed', '${jess.id}') returning id;`);
  check(Boolean((await upload(jess, fileName(sealedNote))).error), 'B: and an upload is refused: the feature stays off without its guard');
  check(Boolean((await jess.c.rpc('add_car_note', { p_rego: rego, p_body: 'No guard' })).error), 'B: so is a new note');
  const jobsBefore = await jobPhotoFlow(jess, sam, mia);
  console.log(`   job photos without the guard: ${jobsBefore}`);

  // To show what the guard stops, open the policies as if the guard didn't matter (car_notes_on always true).
  carNotesOnDef = `${psql(`select pg_get_functiondef('private.car_notes_on()'::regprocedure);`)};`;
  psql(`create or replace function private.car_notes_on() returns boolean language sql stable security definer set search_path = '' as $$
          select true; $$;`);
  swapped = true;

  const raceNote = await addNote(kim, 'B race');
  await Promise.all(Array.from({ length: 10 }, () => upload(kim, fileName(raceNote))));
  note(filesIn(raceNote) > 2, '10 uploads at once into one folder', `${filesIn(raceNote)} landed, the cap is 2 unlisted a person`);
  await clearFolder(raceNote);

  const linkNote = await addNote(kim, 'B links');
  const linkNames = Array.from({ length: 10 }, () => fileName(linkNote));
  const tokens = await Promise.all(linkNames.map((nm) => mint(kim, nm)));
  await Promise.all(linkNames.map((nm, i) => sendWithLink(kim, nm, tokens[i])));
  note(filesIn(linkNote) > 2, '10 signed upload links made while the folder was empty, then used', `${filesIn(linkNote)} landed`);
  await clearFolder(linkNote);

  const goneNote = await addNote(kim, 'B gone');
  const goneName = fileName(goneNote);
  const goneToken = await mint(kim, goneName);
  await mia.c.rpc('delete_car_note', { p_note: goneNote });
  note(!(await sendWithLink(kim, goneName, goneToken)).error, 'a signed upload link used after its note is deleted');

  const outNote = await addNote(kim, 'B turned off');
  const outName = fileName(outNote);
  const outToken = await mint(kim, outName);
  psql(`update public.staff set active = false where id = '${kim.id}';`);
  const outTry = await sendWithLink(kim, outName, outToken);
  psql(`update public.staff set active = true where id = '${kim.id}';`);
  note(!outTry.error, 'a signed upload link used after the login is turned off');

  const upNote = await addNote(kim, 'B upsert');
  const upName = fileName(upNote);
  const upToken = await mint(kim, upName, true);
  await sendWithLink(kim, upName, upToken, jpeg(3000, 1));
  await kim.c.rpc('add_car_note_photo', { p_note: upNote, p_path: upName });
  const upTry = await sendWithLink(kim, upName, upToken, jpeg(3000, 2));
  const upBytes = await download(kim, upName);
  note(!upTry.error && upBytes?.[100] === 2, 'an upsert through a signed upload link over a listed photo', `stored byte now ${upBytes?.[100]}`);

  const fullNote = await addNote(kim, 'B full');
  for (let i = 0; i < 3; i += 1) {
    const nm = fileName(fullNote);
    await upload(kim, nm);
    await kim.c.rpc('add_car_note_photo', { p_note: fullNote, p_path: nm });
  }
  const srcNote = await addNote(kim, 'B source');
  const src = fileName(srcNote);
  await upload(kim, src);
  const copyTry = await kim.c.storage.from(BUCKET).copy(src, fileName(fullNote));
  const moveTry = await kim.c.storage.from(BUCKET).move(src, fileName(fullNote));
  note(!copyTry.error || !moveTry.error, 'a copy or a move into a note with 3 photos',
    `copy ${copyTry.error ? 'refused' : 'landed'}, move ${moveTry.error ? 'refused' : 'landed'}; the policies stop both without the guard`);

  // A copy goes round the bucket's own 2 MB and JPEG-only limits.
  const bigJob = `${doneTask(kim, sam)}/${randomUUID()}.jpg`;
  const bigUp = await kim.c.storage.from(JOBS).upload(bigJob, jpeg(2.5 * 1024 * 1024), opts);
  const bigNote = await addNote(kim, 'B big copy');
  const bigCopy = await kim.c.storage.from(JOBS).copy(bigJob, fileName(bigNote), { destinationBucket: BUCKET });
  note(!bigUp.error && !bigCopy.error && filesIn(bigNote) === 1, 'a 2.5 MB job photo copied into a note\'s folder',
    bigUp.error?.message ?? bigCopy.error?.message ?? 'it landed');
  const pngNote = await addNote(kim, 'B PNG copy');
  const pngCopy = await kim.c.storage.from(BUCKET).copy(src, fileName(pngNote), { copyMetadata: false, metadata: { mimetype: 'image/png' } });
  note(!pngCopy.error && filesIn(pngNote) === 1, 'a copy into a note\'s folder that says it is a PNG', pngCopy.error?.message ?? 'it landed');

  // Put the guard back exactly as it was.
  psql(carNotesOnDef);
  swapped = false;
  psql(guardSql);
  check(guardPresent(), 'B: the guard is back, as it was before the run');

  // ---- Part A: with the guard ------------------------------------------------------------------------------------------
  check((await jess.c.rpc('car_notes_enabled')).data === true, 'A: with the guard in place, car_notes_enabled() is true');
  // Disabled rather than dropped (only the table's owner or a superuser can do that, so not in pgTAP). Rolled back.
  const kinds = psqlAs('supabase_admin', `begin;
    alter table storage.objects disable trigger car_note_file_guard; select private.car_notes_on();
    alter table storage.objects enable replica trigger car_note_file_guard; select private.car_notes_on();
    alter table storage.objects enable always trigger car_note_file_guard; select private.car_notes_on();
    rollback;`).split('\n').filter((l) => /^[tf]$/.test(l)).join(',');
  check(kinds === 'f,f,t', 'A: the guard trigger disabled, or set to fire only for replicas, reads as off; set to always fire, on',
    `got ${kinds}`);
  // Job photos never depend on the car-notes tables: in a new session (so the guard is compiled fresh) with
  // public.car_notes renamed away, a job-photos insert and update still go through. Rolled back.
  let freshJobs = '';
  try {
    freshJobs = psql(`begin;
      alter table public.car_notes rename to car_notes_gone;
      insert into storage.objects (bucket_id, name) values ('${JOBS}', 'zz-proof-${tag}.jpg');
      update storage.objects set version = 'v2' where bucket_id = '${JOBS}' and name = 'zz-proof-${tag}.jpg';
      select count(*) from storage.objects where bucket_id = '${JOBS}' and name = 'zz-proof-${tag}.jpg' and version = 'v2';
      rollback;`);
  } catch (e) {
    freshJobs = e instanceof Error ? e.message.split('\n')[0] : 'error';
  }
  check(freshJobs === '1', 'A: with public.car_notes gone, a fresh session still inserts and updates a job photo', freshJobs);

  const n1 = await addNote(jess, 'Dent on rear door');
  const p1 = fileName(n1);
  const up1 = await upload(jess, p1, jpeg(5000, 3));
  const at1 = await jess.c.rpc('add_car_note_photo', { p_note: n1, p_path: p1 });
  const read1 = await sam.c.rpc('car_notes_for', { p_rego: rego });
  const listed1 = read1.data?.find((r) => r.id === n1)?.photo_paths ?? [];
  const bytes1 = await download(sam, p1);
  check(!up1.error && !at1.error && listed1.length === 1 && listed1[0] === p1 && bytes1?.length === 5000 && bytes1[100] === 3,
    'A: a normal upload and attach works, and someone else reads the note and the photo',
    up1.error?.message ?? at1.error?.message ?? `${listed1.length} listed, ${bytes1?.length} bytes`);

  const big = await upload(jess, fileName(n1), jpeg(2.5 * 1024 * 1024));
  check(Boolean(big.error) && filesIn(n1) === 1, 'A: a 2.5 MB file is refused (the bucket takes 2 MB at most)', big.error?.message);
  const bigName = fileName(n1);
  const bigLink = await sendWithLink(jess, bigName, await mint(jess, bigName), jpeg(2.5 * 1024 * 1024));
  check(Boolean(bigLink.error) && filesIn(n1) === 1, 'A: and so is one sent through a signed upload link', bigLink.error?.message);

  const n2 = await addNote(jess, 'Race');
  const race = await Promise.all(Array.from({ length: 10 }, () => upload(jess, fileName(n2))));
  check(filesIn(n2) === 2 && race.filter((r) => !r.error).length === 2, 'A: 10 uploads at once into one folder by one person: 2 land (unlisted)',
    `${filesIn(n2)} in the folder, ${race.filter((r) => !r.error).length} said ok`);

  const n3 = await addNote(jess, 'Links');
  const names3 = Array.from({ length: 10 }, () => fileName(n3));
  const tokens3 = await Promise.all(names3.map((nm) => mint(jess, nm)));
  check(tokens3.length === 10, 'A: 10 signed upload links are made (the folder is empty then)');
  await Promise.all(names3.map((nm, i) => sendWithLink(jess, nm, tokens3[i])));
  check(filesIn(n3) === 2, 'A: used at once, they land 2 files', `${filesIn(n3)} landed`);

  const n4 = await addNote(jess, 'Old note');
  psql(`update public.car_notes set created_at = now() - interval '30 days' where id = '${n4}';`);
  const old = fileName(n4);
  const oldUp = await upload(sam, old);
  const oldAt = await sam.c.rpc('add_car_note_photo', { p_note: n4, p_path: old });
  const oldRead = (await jess.c.rpc('car_notes_for', { p_rego: rego })).data?.find((r) => r.id === n4);
  check(!oldUp.error && !oldAt.error && oldRead?.photo_paths?.[0] === old && oldRead?.photo_added_by?.[0] === 'Sam',
    'A: someone else adds a photo to a 30-day-old note, and the note says who', oldUp.error?.message ?? oldAt.error?.message);

  const n5 = await addNote(jess, 'Deleted');
  const goneA = fileName(n5);
  const goneTok = await mint(jess, goneA);
  await mia.c.rpc('delete_car_note', { p_note: n5 });
  const goneUse = await sendWithLink(jess, goneA, goneTok);
  check(Boolean(goneUse.error) && filesIn(n5) === 0, 'A: a signed upload link used after its note is deleted is refused', goneUse.error?.message);

  const n6 = await addNote(jess, 'Turned off');
  const out = fileName(n6);
  const outTok = await mint(jess, out);
  psql(`update public.staff set active = false where id = '${jess.id}';`);
  const outUse = await sendWithLink(jess, out, outTok);
  psql(`update public.staff set active = true where id = '${jess.id}';`);
  check(Boolean(outUse.error) && filesIn(n6) === 0, 'A: a signed upload link used after the login is turned off is refused', outUse.error?.message);

  const n7 = await addNote(jess, 'Upsert');
  const up = fileName(n7);
  const upTok = await mint(jess, up, true);
  const first = await sendWithLink(jess, up, upTok, jpeg(3000, 1));
  const listed = await jess.c.rpc('add_car_note_photo', { p_note: n7, p_path: up });
  check(!first.error && !listed.error, 'A: a signed upsert link uploads and the photo is listed', first.error?.message ?? listed.error?.message);
  const again = await sendWithLink(jess, up, upTok, jpeg(3000, 2));
  const kept = await download(sam, up);
  check(Boolean(again.error) && kept?.[100] === 1 && kept.length === 3000,
    'A: the same upsert link used again over the listed photo is refused, and the stored bytes are unchanged',
    `${again.error?.message ?? 'it landed'}; stored byte ${kept?.[100]}`);
  const plainOver = await upload(jess, up, jpeg(3000, 4), true);
  check(Boolean(plainOver.error) && (await download(sam, up))?.[100] === 1, 'A: and a plain upload with upsert over it is refused too', plainOver.error?.message);

  const n8 = await addNote(jess, 'Full');
  await upload(jess, fileName(n8));
  const n9 = await addNote(jess, 'Source');
  const srcA = fileName(n9);
  await upload(jess, srcA);
  const copy1 = await jess.c.storage.from(BUCKET).copy(srcA, fileName(n8));
  check(!copy1.error && filesIn(n8) === 2, 'A: a copy into a folder within the cap works (the policy and the guard allow it)', copy1.error?.message);
  const copy2 = await jess.c.storage.from(BUCKET).copy(srcA, fileName(n8));
  check(Boolean(copy2.error) && filesIn(n8) === 2, 'A: a copy past the cap (2 unlisted a person) is refused', copy2.error?.message);
  const move1 = await jess.c.storage.from(BUCKET).move(srcA, fileName(n8));
  const move2 = await jess.c.storage.from(BUCKET).move(srcA, fileName(n9));
  check(Boolean(move1.error) && Boolean(move2.error) && filesIn(n8) === 2 && filesIn(n9) === 1,
    'A: a move into the full folder, or a rename inside its own folder, is refused', `${move1.error?.message}; ${move2.error?.message}`);
  const bigJobA = `${doneTask(jess, sam)}/${randomUUID()}.jpg`;
  const bigUpA = await jess.c.storage.from(JOBS).upload(bigJobA, jpeg(2.5 * 1024 * 1024), opts);
  const n11 = await addNote(jess, 'Big copy');
  const bigCopyA = await jess.c.storage.from(JOBS).copy(bigJobA, fileName(n11), { destinationBucket: BUCKET });
  check(!bigUpA.error && Boolean(bigCopyA.error) && filesIn(n11) === 0,
    'A: a 2.5 MB job photo copied into a note\'s folder is refused (a copy goes round the bucket\'s 2 MB limit)',
    bigUpA.error?.message ?? bigCopyA.error?.message);
  const pngCopyA = await jess.c.storage.from(BUCKET).copy(srcA, fileName(n11), { copyMetadata: false, metadata: { mimetype: 'image/png' } });
  check(Boolean(pngCopyA.error) && filesIn(n11) === 0, 'A: a copy that says it is a PNG is refused (and round the JPEG-only rule)',
    pngCopyA.error?.message);

  const samName = fileName(n1);
  const samTry = await upload(sam, samName);
  const jessListsSams = await jess.c.rpc('add_car_note_photo', { p_note: n1, p_path: samName });
  const samLists = await sam.c.rpc('add_car_note_photo', { p_note: n1, p_path: samName });
  check(!samTry.error && Boolean(jessListsSams.error) && !samLists.error && filesIn(n1) === 2,
    'A: someone else uploads into the note\'s folder and lists it; nobody lists a file someone else uploaded',
    samTry.error?.message ?? samLists.error?.message);

  // The day: 20 files a person a yard day, also when the last few links are used at once.
  const made18 = todayFor(jess);
  let filler = null;
  while (todayFor(jess) < 18) {
    if (!filler || filesIn(filler) >= 2) filler = await addNote(jess, `Filler ${randomUUID().slice(0, 4)}`);
    const r = await upload(jess, fileName(filler));
    if (r.error) throw new Error(`filler upload refused (${r.error.message})`);
  }
  const dayA = await addNote(jess, 'Day A');
  const dayB = await addNote(jess, 'Day B');
  const dayNames = [dayA, dayA, dayA, dayB, dayB].map(fileName);
  const dayTokens = await Promise.all(dayNames.map((nm) => mint(jess, nm)));
  await Promise.all(dayNames.map((nm, i) => sendWithLink(jess, nm, dayTokens[i])));
  check(todayFor(jess) === 20, 'A: at 18 files today, 5 links used at once land 2: 20 a person a yard day',
    `${made18} before the filler, ${todayFor(jess)} now`);
  const dayLate = await upload(jess, fileName(dayB));
  check(Boolean(dayLate.error) && todayFor(jess) === 20, 'A: and the next upload today is refused', dayLate.error?.message);
  check(!(await upload(sam, fileName(await addNote(sam, 'Sam still can')))).error, 'A: someone else still uploads today');

  // Deleting a note gives back its leftovers too; the manager removes them all and the folder is empty.
  const n10 = await addNote(mia, 'Leftovers');
  const keep = fileName(n10);
  await upload(mia, keep);
  await mia.c.rpc('add_car_note_photo', { p_note: n10, p_path: keep });
  await upload(mia, fileName(n10));
  await upload(mia, fileName(n10));
  const del = await mia.c.rpc('delete_car_note', { p_note: n10 });
  check(!del.error && del.data?.length === 3 && del.data.includes(keep), 'A: delete_car_note returns all 3 files (1 listed, 2 not)',
    del.error?.message ?? `${del.data?.length} returned`);
  const removed = await mia.c.storage.from(BUCKET).remove(del.data ?? []);
  check(!removed.error && removed.data?.length === 3 && filesIn(n10) === 0, 'A: the manager removes them and the folder is empty', removed.error?.message);

  // Only managers delete files, so a groomer's own clean-up of a failed listing does nothing. Two of today's leftovers
  // then block that groomer on that note, in their own words, until yard midnight; yesterday's don't count.
  const nL = await addNote(sam, 'Lockout');
  const lockNames = [fileName(nL), fileName(nL)];
  const lockUps = [await upload(lou, lockNames[0]), await upload(lou, lockNames[1])];
  const lockRemove = await lou.c.storage.from(BUCKET).remove(lockNames);
  check(lockUps.every((r) => !r.error) && (lockRemove.data?.length ?? 0) === 0 && filesIn(nL) === 2,
    'A: a groomer removing their own 2 unlisted files leaves them there', lockUps.find((r) => r.error)?.error?.message ?? `${filesIn(nL)} in the folder`);
  const lockThird = await upload(lou, fileName(nL));
  const LOCK_WORDS = 'Two of your photos for this note didn\'t finish today. Try again tomorrow or ask a manager.';
  check(lockThird.error?.message === LOCK_WORDS && filesIn(nL) === 2, 'A: their third upload today on that note is refused in its own words',
    lockThird.error?.message ?? 'it landed');
  psql(`update storage.objects set created_at = created_at - interval '1 day' where bucket_id = '${BUCKET}' and name like '${nL}/%';`);
  const lockNextDay = await upload(lou, fileName(nL));
  check(!lockNextDay.error && filesIn(nL) === 3, 'A: once those 2 are from yesterday, the next upload goes in', lockNextDay.error?.message);

  // ---- Part C: two people list the third photo on a note at the same moment ------------------------------------------
  // Mia writes a note with 2 photos; then Sam and Lou each upload one at once (both go up: the note has 2) and list
  // them at once. add_car_note_photo counts under the note's row lock, so exactly one wins. Five rounds, then five more
  // with each person's upload and listing run as one chain, both chains at once (there the loser may be stopped at the upload).
  const listedOn = (note) => Number(psql(`select count(*) from public.car_note_photos where note_id = '${note}'`));
  const outcomes = [];
  for (let round = 0; round < 10; round += 1) {
    const nr = await addNote(mia, `Race ${round}`);
    // The first 2 photo rows are written directly (no files), so ten rounds don't use up Mia's 20 files a day.
    psql(`insert into public.car_note_photos (note_id, path, added_by) values
      ('${nr}', '${fileName(nr)}', '${mia.id}'), ('${nr}', '${fileName(nr)}', '${mia.id}');`);
    const names = [fileName(nr), fileName(nr)];
    const people = [sam, lou];
    let ups;
    let ats;
    if (round < 5) {
      ups = await Promise.all(people.map((p, i) => upload(p, names[i])));
      ats = await Promise.all(people.map((p, i) => p.c.rpc('add_car_note_photo', { p_note: nr, p_path: names[i] })));
    } else {
      const both = await Promise.all(people.map(async (p, i) => {
        const up = await upload(p, names[i]);
        return [up, up.error ? up : await p.c.rpc('add_car_note_photo', { p_note: nr, p_path: names[i] })];
      }));
      ups = both.map((b) => b[0]);
      ats = both.map((b) => b[1]);
    }
    const won = ats.filter((r) => !r.error).length;
    const lostWords = ats.find((r) => r.error)?.error?.message ?? '';
    outcomes.push(`${ups.filter((r) => !r.error).length}up/${won}won/${listedOn(nr)}listed`);
    // In a chained round the loser may be refused at the upload (the guard sees 3 listed) or at the listing.
    check((round >= 5 || ups.every((r) => !r.error)) && won === 1 && lostWords === 'Up to 3 photos a note.' && listedOn(nr) === 3,
      `C: round ${round + 1}, two people list the third photo at once: exactly 3 listed`, `${outcomes.at(-1)}; the other is told: ${lostWords}`);
  }

  const jobsAfter = await jobPhotoFlow(jess, sam, mia);
  console.log(`   job photos with the guard:    ${jobsAfter}`);
  check(jobsAfter === jobsBefore && jobsAfter.startsWith('upload:ok attach:ok list:1'),
    'A: job photos upload, list and delete exactly as they did without the guard');
} catch (e) {
  if (!stopping) {
    failed += 1;
    console.log(`FAIL: stopped early (${e instanceof Error ? e.message.split('\n')[0] : 'error'})`);
  }
} finally {
  await cleanUp();
}
console.log(`${passed} passed, ${failed} failed. Without the guard, ${seen.filter(Boolean).length} of ${seen.length} attempts got through.`);
process.exit(failed ? 1 : 0);
