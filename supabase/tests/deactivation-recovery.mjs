import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const db = new PGlite();
const load = p => readFileSync(p, 'utf8');
// This isolated PGlite fixture simulates Supabase auth and storage; it never connects to hosted data.
const base = fileURLToPath(new URL('../..', import.meta.url));
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
create table auth.sessions(id uuid primary key, user_id uuid, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.user', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('session_id', current_setting('request.session',true)) $$;
grant usage on schema auth, storage to authenticated, anon; grant execute on function auth.uid(),auth.jwt() to authenticated, anon;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
`);
await db.exec(load(`${base}/supabase/tests/local_base_fixture.sql`));
await db.exec(load(`${base}/supabase/migrations/20261104210428_account_deactivation.sql`));
await db.exec(load(`${base}/supabase/migrations/20261205120000_resumable_account_deactivation.sql`));

const u='00000000-0000-0000-0000-0000000000d1', s1='10000000-0000-0000-0000-0000000000d1', s2='10000000-0000-0000-0000-0000000000d2';
const other='00000000-0000-0000-0000-0000000000d9', so='10000000-0000-0000-0000-0000000000d9';
await db.exec(`insert into auth.users values ('${u}','u@example.test',now()),('${other}','o@example.test',now());
insert into auth.sessions(id,user_id) values ('${s1}','${u}'),('${so}','${other}');
insert into public.profiles(id,name,email) values ('${u}','U','u@example.test'),('${other}','O','o@example.test');`);

async function as(user, session) { await db.exec(`reset role; set "request.user" = '${user}'; set "request.session" = '${session}'; set role authenticated;`); }
async function service() { await db.exec(`reset role; set role service_role;`); }
async function superuser() { await db.exec('reset role;'); }
async function one(sql) { return (await db.query(sql)).rows[0]; }
function check(v,msg) { if (!v) throw new Error(msg); console.log('PASS',msg); }
async function fails(sql,msg,expected){try{await db.exec(sql);throw new Error('unexpected success')}catch(e){if(e.message==='unexpected success')throw new Error(`${msg}: unexpected success`);if(expected&&!e.message.includes(expected))throw new Error(`${msg}: expected "${expected}", got "${e.message}"`);console.log('PASS',msg)}}
const state = async id => { await superuser(); return (await one(`select private.account_state('${id}') s`)).s; };
const begin = async (session) => { await service(); return (await one(`select public.begin_or_resume_account_deactivation('${u}','${session}') r`)).r; };

// Clients cannot drive the deactivation themselves.
await as(u, s1);
await fails(`select public.begin_or_resume_account_deactivation('${u}','${s1}')`, 'client cannot call begin_or_resume', 'permission denied');
await fails(`select public.pending_account_deactivations()`, 'client cannot list pending deactivations', 'permission denied');
check((await one(`select public.my_account_state() s`)).s === 'active', 'own state visible to the user: active');

// Start with the verified session; a forged/unknown session is refused.
await service();
await fails(`select public.begin_or_resume_account_deactivation('${u}','${so}')`, 'another user\'s session cannot start it', 'Session is no longer active');
check(await state(u) === 'active', 'refused start changes nothing');
check(await begin(s1) === 'started', 'start with own session');
check(await state(u) === 'deactivating', 'state: deactivating');

// The old bug: a retry after a failed Auth step used to fail here. Now it resumes,
// even from a brand new session (user signed in again because the ban never happened).
await superuser(); await db.exec(`insert into auth.sessions(id,user_id) values ('${s2}','${u}')`);
check(await begin(s2) === 'resumed', 'retry resumes the deactivation (new session)');
check(await begin('20000000-0000-0000-0000-000000000000') === 'resumed', 'resume does not need the old session to still exist');

// The user (RLS hides the deleted profile) can still learn their own account state.
await as(u, s2);
check((await db.query(`select id from public.profiles where id='${u}'`)).rows.length === 0, 'deleted profile hidden by RLS');
check((await one(`select public.my_account_state() s`)).s === 'deactivating', 'own state visible: deactivating');

// Operator view.
await service();
check((await db.query(`select * from public.pending_account_deactivations(interval '0 seconds')`)).rows.some(r => r.user_id === u), 'operator sees the stuck deactivation');
check((await db.query(`select * from public.pending_account_deactivations(interval '1 hour')`)).rows.length === 0, 'fresh deactivations are not reported yet');

// Confirmation is idempotent.
await db.exec(`select public.complete_account_deactivation('${u}')`);
await db.exec(`select public.complete_account_deactivation('${u}')`);
check(await state(u) === 'deactivated', 'confirm twice -> deactivated');
check(await begin(s2) === 'completed', 'calling again after completion reports completed');
await service();
await fails(`select public.complete_account_deactivation('${other}')`, 'cannot confirm an active account', 'Pending deactivation not found');

// A restoration in progress blocks both resume and confirmation.
await superuser(); await db.exec(`update public.profiles set restoration_started_at = now() where id='${u}'`);
check(await state(u) === 'restoring', 'state: restoring');
await service();
await fails(`select public.begin_or_resume_account_deactivation('${u}','${s2}')`, 'resume refused during restoration', 'RESTORATION_IN_PROGRESS');
await fails(`select public.complete_account_deactivation('${u}')`, 'confirm refused during restoration', 'Pending deactivation not found');

// After restoration, sessions from before it cannot start a new deactivation; a new one can.
await superuser(); await db.exec(`update public.profiles set is_deleted=false, restoration_started_at=null where id='${u}'`);
check(await state(u) === 'active', 'restored -> active');
await service();
await fails(`select public.begin_or_resume_account_deactivation('${u}','${s2}')`, 'pre-restoration session cannot deactivate again', 'Session is no longer active');
await superuser(); await db.exec(`insert into auth.sessions(id,user_id,created_at) values ('30000000-0000-0000-0000-0000000000d3','${u}', clock_timestamp() + interval '1 second')`);
check(await begin('30000000-0000-0000-0000-0000000000d3') === 'started', 'fresh session after restoration can deactivate again');

// The other account was never affected.
check(await state(other) === 'active', 'other account untouched');
console.log('Resumable deactivation tests passed');
