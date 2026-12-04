-- Resumable account deactivation.
--
-- The deactivate-account Edge Function runs: mark profile deleted -> sign out -> ban in Auth
-- -> confirm. If a step after the first one failed, the account stayed half-deactivated:
-- data was already blocked by RLS, but the user could still sign in (not banned), and a
-- retry failed at the first step ("Active profile not found"), so nobody could finish it.
--
-- Account lifecycle (public.profiles):
--   active        is_deleted = false
--   deactivating  is_deleted = true,  deactivation_completed_at is null,     restoration_started_at is null
--   deactivated   is_deleted = true,  deactivation_completed_at is not null, restoration_started_at is null
--   restoring     is_deleted = true,  restoration_started_at is not null   (operator, scripts/restore-account.mjs)
--
-- Every step is now idempotent, and a verified caller can resume a deactivation that was
-- already started for their own account. Resuming only moves the account further towards
-- "deactivated" (the user already asked for it), so it never grants access.
--
-- 20261104210428_account_deactivation.sql is already deployed and is not modified.

create or replace function private.account_state(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.id is null then 'none'
    when not p.is_deleted then 'active'
    when p.restoration_started_at is not null then 'restoring'
    when p.deactivation_completed_at is null then 'deactivating'
    else 'deactivated'
  end
  from (select 1) one
  left join public.profiles p on p.id = p_user_id;
$$;
revoke all on function private.account_state(uuid) from public, anon, authenticated;

-- Start a deactivation (active account, verified current session) or resume one that is
-- already under way. Returns 'started', 'resumed' or 'completed'.
create function public.begin_or_resume_account_deactivation(p_user_id uuid, p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
begin
  -- Serialise concurrent requests for the same account (double click, two tabs).
  perform 1 from public.profiles where id = p_user_id for update;
  v_state := private.account_state(p_user_id);

  if v_state = 'deactivating' then
    return 'resumed';
  elsif v_state = 'deactivated' then
    return 'completed';
  elsif v_state = 'restoring' then
    raise exception 'RESTORATION_IN_PROGRESS' using errcode = 'P0001';
  elsif v_state = 'none' then
    raise exception 'Active profile not found' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from auth.sessions s
    join public.profiles p on p.id = s.user_id
    where s.id = p_session_id and s.user_id = p_user_id
      and (p.deleted_at is null or s.created_at > p.deleted_at)
      and (p.sessions_valid_after is null or s.created_at > p.sessions_valid_after)
  ) then
    raise exception 'Session is no longer active' using errcode = 'P0001';
  end if;

  update public.profiles
  set is_deleted = true, deleted_at = clock_timestamp(), deactivation_completed_at = null,
      restoration_started_at = null
  where id = p_user_id;
  return 'started';
end;
$$;
revoke all on function public.begin_or_resume_account_deactivation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.begin_or_resume_account_deactivation(uuid, uuid) to service_role;

-- Idempotent confirmation: succeeds for an account that is deactivating or already
-- deactivated; refuses active accounts and accounts an operator is restoring.
create or replace function public.complete_account_deactivation(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  v_state := private.account_state(p_user_id);
  if v_state = 'deactivated' then
    return;
  elsif v_state <> 'deactivating' then
    raise exception 'Pending deactivation not found' using errcode = 'P0001';
  end if;
  update public.profiles set deactivation_completed_at = clock_timestamp() where id = p_user_id;
end;
$$;
revoke all on function public.complete_account_deactivation(uuid) from public, anon, authenticated;
grant execute on function public.complete_account_deactivation(uuid) to service_role;

-- The signed-in user's own account state. RLS hides a deleted profile from its owner, so
-- without this the app cannot tell "deactivated" from "profile not created yet" and leaves
-- a live Auth session with no usable account. Reveals nothing about other users.
create function public.my_account_state()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is null then 'none' else private.account_state((select auth.uid())) end;
$$;
revoke all on function public.my_account_state() from public, anon, authenticated;
grant execute on function public.my_account_state() to authenticated;

-- Operator view of deactivations that never finished (for scripts/finish-deactivation.mjs).
create function public.pending_account_deactivations(p_older_than interval default interval '10 minutes')
returns table (user_id uuid, deleted_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.deleted_at from public.profiles p
  where p.is_deleted and p.deactivation_completed_at is null and p.restoration_started_at is null
    and p.deleted_at < now() - p_older_than
  order by p.deleted_at;
$$;
revoke all on function public.pending_account_deactivations(interval) from public, anon, authenticated;
grant execute on function public.pending_account_deactivations(interval) to service_role;
