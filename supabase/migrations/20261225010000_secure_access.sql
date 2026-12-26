-- Closes the open read access of the first migration.
--   * Signed-in users read only bills they host or belong to, and only their own profile.
--   * Guests have no table access. They get a random token when they join, which opens
--     one bill, read-only, for 6 hours.
--   * Plan limits are enforced here rather than only in the UI.

-- ---------------------------------------------------------------- old access
drop policy "read" on public.profiles;
drop policy "read" on public.guests;
drop policy "read" on public.bills;
drop policy "read" on public.bill_members;
drop policy "read" on public.expenses;
drop policy "read" on public.expense_splits;
drop policy "add guest" on public.guests;
drop policy "guest joins" on public.bill_members;
drop policy "guest refreshes" on public.bill_members;
drop policy "host adds" on public.bill_members;

revoke all on all tables in schema public from anon;
revoke all on public.guests from authenticated;
revoke update on public.bill_members from authenticated;
revoke insert on public.bills from authenticated;
grant insert (name, code, host_id, status) on public.bills to authenticated;
revoke insert on public.bill_members from authenticated;
grant insert (bill_id, user_id, role, member_type) on public.bill_members to authenticated;
-- The address is copied from auth.users once the user has confirmed it.
revoke update (email) on public.profiles from authenticated;

alter table public.bill_members drop column expires_at;
-- A guest record belongs to one bill, so a name given on one bill never shows on another.
alter table public.guests drop constraint guests_email_key;
alter table public.bills add constraint bills_code_format check (code ~ '^[A-Z0-9]{6,8}$');
create index on public.bill_members (user_id);

create table public.guest_sessions (
  token_hash text primary key,
  member_id uuid not null references public.bill_members (id) on delete cascade,
  expires_at timestamptz not null
);
create index on public.guest_sessions (member_id);
alter table public.guest_sessions enable row level security;
revoke all on public.guest_sessions from anon, authenticated;

-- ---------------------------------------------------------------- read rules
create function public.is_bill_member(bill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bill_members
    where bill_id = bill and user_id = (select auth.uid())
  )
$$;

create policy "read own" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
-- host_id is checked directly so that "insert ... returning" can see the new row.
create policy "members read" on public.bills for select to authenticated
  using (host_id = (select auth.uid()) or public.is_bill_member(id));
create policy "members read" on public.bill_members for select to authenticated
  using (public.is_bill_member(bill_id));
create policy "members read" on public.expenses for select to authenticated
  using (public.is_bill_member(bill_id));
create policy "members read" on public.expense_splits for select to authenticated
  using (exists (select 1 from public.expenses e
                 where e.id = expense_id and public.is_bill_member(e.bill_id)));
create policy "host adds registered" on public.bill_members for insert to authenticated
  with check (public.is_bill_host(bill_id) and member_type = 'registered' and role = 'member');
-- The host row must stay, or the host would lose sight of the bill.
drop policy "host removes" on public.bill_members;
create policy "host removes" on public.bill_members for delete to authenticated
  using (public.is_bill_host(bill_id) and role <> 'host');

-- ---------------------------------------------------------------- plan limits
create function public.enforce_bill_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  plan text;
begin
  -- Locking the profile stops two simultaneous inserts from both passing the count.
  select account_type into plan from public.profiles where id = new.host_id for update;
  if plan is distinct from 'premium' and (
    select count(*) from public.bills
    where host_id = new.host_id
      and created_at >= date_trunc('month', now(), 'Asia/Manila')
  ) >= 5 then
    raise exception 'Monthly bill limit reached for this plan';
  end if;
  return new;
end $$;
create trigger enforce_bill_limit before insert on public.bills
  for each row execute function public.enforce_bill_limit();

create function public.enforce_member_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  plan text;
begin
  perform 1 from public.bills where id = new.bill_id for update;
  select p.account_type into plan
  from public.bills b join public.profiles p on p.id = b.host_id
  where b.id = new.bill_id;
  if plan is distinct from 'premium' and (
    select count(*) from public.bill_members where bill_id = new.bill_id
  ) >= 3 then
    raise exception 'This bill is full';
  end if;
  return new;
end $$;
create trigger enforce_member_limit before insert on public.bill_members
  for each row execute function public.enforce_member_limit();

-- The host becomes a member in the same transaction that creates the bill.
create function public.add_host_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.bill_members (bill_id, user_id, role, member_type)
  values (new.id, new.host_id, 'host', 'registered');
  return new;
end $$;
create trigger add_host_member after insert on public.bills
  for each row execute function public.add_host_member();

create function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.sync_profile_email();

-- ---------------------------------------------------------------- functions for the app
-- Internal: the active bill behind an invite code.
create function public.bill_for_code(p_code text) returns public.bills
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bills;
begin
  select * into b from public.bills where code = upper(trim(p_code));
  if b.id is null then raise exception 'Invalid invite code'; end if;
  if b.status <> 'active' then raise exception 'This bill is no longer active'; end if;
  return b;
end $$;

create function public.check_invite(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'name', b.name) from public.bill_for_code(p_code) b
$$;

-- Signed-in user joins with a code. Joining twice is harmless.
create function public.join_bill(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := public.bill_for_code(p_code);
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to join this bill'; end if;
  if not public.is_bill_member(b.id) then
    insert into public.bill_members (bill_id, user_id, role, member_type)
    values (b.id, me, 'member', 'registered');
  end if;
  return b.id;
end $$;

-- Guest joins with a code. Returns one of:
--   {status: 'registered'}  the email has an account, so they must sign in
--   {status: 'needs_name'}  not on this bill yet, call again with a name
--   {status: 'joined', bill_id, token, expires_at}
-- The email is not verified. It only picks which guest on this bill is viewing, and
-- everyone holding the code can already view the bill, so the name is not returned.
create function public.join_as_guest(
  p_code text, p_email text, p_first_name text default null, p_last_name text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := public.bill_for_code(p_code);
  v_email text := lower(trim(p_email));
  v_member uuid;
  v_guest uuid;
  v_token text := gen_random_uuid()::text || gen_random_uuid()::text;
  v_expires timestamptz := now() + interval '6 hours';
begin
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Please enter a valid email';
  end if;
  if exists (select 1 from public.profiles where email = v_email) then
    return jsonb_build_object('status', 'registered');
  end if;

  -- Serialises joins so that one guest cannot be added twice.
  perform 1 from public.bills where id = b.id for update;

  select m.id into v_member
  from public.bill_members m join public.guests g on g.id = m.guest_id
  where m.bill_id = b.id and g.email = v_email
  limit 1;

  if v_member is null then
    if coalesce(trim(p_first_name), '') = '' or coalesce(trim(p_last_name), '') = '' then
      return jsonb_build_object('status', 'needs_name');
    end if;
    insert into public.guests (first_name, last_name, email)
    values (left(trim(p_first_name), 60), left(trim(p_last_name), 60), v_email)
    returning id into v_guest;
    insert into public.bill_members (bill_id, guest_id, role, member_type)
    values (b.id, v_guest, 'member', 'guest')
    returning id into v_member;
  end if;

  delete from public.guest_sessions where expires_at < now();
  insert into public.guest_sessions (token_hash, member_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_member, v_expires);

  return jsonb_build_object(
    'status', 'joined', 'bill_id', b.id, 'token', v_token, 'expires_at', v_expires);
end $$;

-- Host adds a guest by hand.
create function public.add_guest(
  p_bill uuid, p_first_name text, p_last_name text, p_email text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_guest uuid;
begin
  if not public.is_bill_host(p_bill) then raise exception 'Only the host can add members'; end if;
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Invalid email';
  end if;
  if coalesce(trim(p_first_name), '') = '' or coalesce(trim(p_last_name), '') = '' then
    raise exception 'All fields are required';
  end if;
  if exists (select 1 from public.profiles where email = v_email) then
    raise exception 'This email belongs to a registered account. Add them as a registered user instead of a guest.';
  end if;
  perform 1 from public.bills where id = p_bill for update;
  if exists (
    select 1 from public.bill_members m join public.guests g on g.id = m.guest_id
    where m.bill_id = p_bill and g.email = v_email
  ) then
    raise exception 'This guest is already in the bill.';
  end if;
  insert into public.guests (first_name, last_name, email, invited_by)
  values (left(trim(p_first_name), 60), left(trim(p_last_name), 60), v_email, auth.uid())
  returning id into v_guest;
  insert into public.bill_members (bill_id, guest_id, role, member_type)
  values (p_bill, v_guest, 'member', 'guest');
end $$;

-- Everything the bill page shows, in one request. Null when the caller has no access.
-- Guest emails are included for the host only.
create function public.get_bill(p_bill uuid, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_host boolean := public.is_bill_host(p_bill);
begin
  if not (v_host or public.is_bill_member(p_bill) or exists (
    select 1 from public.guest_sessions s join public.bill_members m on m.id = s.member_id
    where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
      and s.expires_at > now() and m.bill_id = p_bill
  )) then
    return null;
  end if;

  return jsonb_build_object(
    'bill', (select to_jsonb(b) from public.bills b where b.id = p_bill),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'role', m.role, 'member_type', m.member_type,
        'user_id', m.user_id, 'guest_id', m.guest_id,
        'profiles', case when p.id is not null then jsonb_build_object(
          'first_name', p.first_name, 'last_name', p.last_name, 'username', p.username) end,
        'guests', case when g.id is not null then jsonb_build_object(
          'first_name', g.first_name, 'last_name', g.last_name,
          'email', case when v_host then g.email end) end
      ) order by m.created_at, m.id), '[]')
      from public.bill_members m
      left join public.profiles p on p.id = m.user_id
      left join public.guests g on g.id = m.guest_id
      where m.bill_id = p_bill),
    'expenses', (
      select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('expense_splits', (
        select coalesce(jsonb_agg(to_jsonb(s)), '[]')
        from public.expense_splits s where s.expense_id = e.id
      )) order by e.created_at desc), '[]')
      from public.expenses e where e.bill_id = p_bill)
  );
end $$;

-- Username search for adding members. Never returns emails.
create function public.search_users(p_query text)
returns table (id uuid, first_name text, last_name text, username text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.username
  from public.profiles p
  where length(trim(p_query)) >= 2
    and position(lower(trim(p_query)) in lower(p.username)) > 0
    and p.id <> (select auth.uid())
  order by p.username
  limit 5
$$;

-- Used by the registration form before an account exists.
create function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.profiles where lower(username) = lower(trim(p_username)))
$$;

-- Functions are callable by everyone by default, so list exactly who may call what.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
grant execute on function public.is_bill_host(uuid), public.is_bill_member(uuid),
  public.join_bill(text), public.add_guest(uuid, text, text, text),
  public.search_users(text) to authenticated;
grant execute on function public.check_invite(text), public.username_available(text),
  public.join_as_guest(text, text, text, text), public.get_bill(uuid, text)
  to anon, authenticated;
