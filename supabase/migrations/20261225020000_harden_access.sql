-- Fixes from the security review of the previous migration.

-- ---------------------------------------------------------------- profiles
-- Usernames are stored in lower case so that lookalikes such as "Ana" and "ana" cannot coexist.
create function public.clean_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.username := coalesce(
    nullif(left(lower(trim(new.username)), 30), ''),
    'user' || left(new.id::text, 8));
  new.first_name := left(trim(new.first_name), 60);
  new.last_name := left(trim(new.last_name), 60);
  new.nickname := left(trim(new.nickname), 60);
  return new;
end $$;
create trigger clean_profile before insert or update on public.profiles
  for each row execute function public.clean_profile();
update public.profiles set username = username;
alter table public.profiles alter column username set not null;

alter table public.bills add constraint bills_name_length check (length(name) <= 200);
alter table public.expenses add constraint expenses_text_length
  check (length(name) <= 200 and length(notes) <= 2000);

-- Whether a confirmed account uses this email. An unconfirmed sign-up proves nothing
-- about who owns the address, so it must not stop that person joining as a guest.
create function public.email_has_account(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.email = p_email and u.email_confirmed_at is not null)
$$;

-- ---------------------------------------------------------------- expenses
revoke update on public.expenses, public.expense_splits from authenticated;
grant update (name, amount, paid_by, split_type, category, expense_date, notes)
  on public.expenses to authenticated;

create function public.check_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select status from public.bills where id = new.bill_id) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  if not exists (select 1 from public.bill_members
                 where bill_id = new.bill_id and new.paid_by in (user_id, guest_id)) then
    raise exception 'The payer is not a member of this bill';
  end if;
  return new;
end $$;
-- "after", so that row level security refuses strangers first.
create trigger check_expense after insert or update on public.expenses
  for each row execute function public.check_expense();

create function public.check_split() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.expenses e join public.bill_members m on m.bill_id = e.bill_id
    where e.id = new.expense_id and new.user_id in (m.user_id, m.guest_id)) then
    raise exception 'A split can only include members of this bill';
  end if;
  return new;
end $$;
create trigger check_split after insert on public.expense_splits
  for each row execute function public.check_split();

-- ---------------------------------------------------------------- removing members
create function public.new_invite_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(
    substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', get_byte(b.bytes, i) % 36 + 1, 1), '')
  from (select extensions.gen_random_bytes(8) as bytes) b, generate_series(0, 7) i
$$;

-- Removing someone also changes the invite code, or they could rejoin with the old one.
revoke delete on public.bill_members from authenticated;
drop policy "host removes" on public.bill_members;

create function public.remove_member(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.bill_members;
begin
  select * into m from public.bill_members where id = p_member;
  if m.id is null or m.role = 'host' or not public.is_bill_host(m.bill_id) then
    raise exception 'Failed to remove';
  end if;
  perform 1 from public.bills where id = m.bill_id for update;
  if exists (
    select 1 from public.expenses e
    left join public.expense_splits s on s.expense_id = e.id
    where e.bill_id = m.bill_id
      and coalesce(m.user_id, m.guest_id) in (e.paid_by, s.user_id)
  ) then
    raise exception 'Cannot remove a member with existing expenses';
  end if;
  delete from public.bill_members where id = p_member;
  update public.bills set code = public.new_invite_code() where id = m.bill_id;
end $$;

-- ---------------------------------------------------------------- joining
create or replace function public.join_bill(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := public.bill_for_code(p_code);
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in to join this bill'; end if;
  -- Taken before the check, so a double click cannot add the same person twice.
  perform 1 from public.bills where id = b.id for update;
  if not public.is_bill_member(b.id) then
    insert into public.bill_members (bill_id, user_id, role, member_type)
    values (b.id, me, 'member', 'registered');
  end if;
  return b.id;
end $$;

-- Same as before, except that only confirmed accounts count as registered and only the
-- joining guest's own expired sessions are cleaned up.
create or replace function public.join_as_guest(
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
  if public.email_has_account(v_email) then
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

  delete from public.guest_sessions where member_id = v_member and expires_at < now();
  insert into public.guest_sessions (token_hash, member_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_member, v_expires);

  return jsonb_build_object(
    'status', 'joined', 'bill_id', b.id, 'token', v_token, 'expires_at', v_expires);
end $$;

create or replace function public.add_guest(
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
  if public.email_has_account(v_email) then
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

revoke execute on all functions in schema public from public;
revoke execute on function public.clean_profile(), public.email_has_account(text),
  public.check_expense(), public.check_split(), public.new_invite_code(),
  public.remove_member(uuid) from anon, authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
