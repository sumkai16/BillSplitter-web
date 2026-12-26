-- Bigger groups, expenses by any member, joining with just a name, receipts and
-- payment details.

-- ---------------------------------------------------------------- 15 people per bill
create or replace function public.enforce_member_limit() returns trigger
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
  ) >= 15 then
    raise exception 'This bill is full';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- who is asking
-- Internal: the caller's profile id or guest id on this bill, or null for a stranger.
create function public.bill_viewer(p_bill uuid, p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when public.is_bill_member(p_bill) then (select auth.uid()) else (
    select m.guest_id
    from public.guest_sessions s join public.bill_members m on m.id = s.member_id
    where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
      and s.expires_at > now() and m.bill_id = p_bill
  ) end
$$;

-- Null for a personal link that the host made and the guest has not opened yet.
alter table public.guest_sessions add column opened_at timestamptz default now();

-- Internal: whether a guest has been on the bill themselves.
create function public.guest_opened(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.guest_sessions
                 where member_id = p_member and opened_at is not null)
$$;

-- Internal: starts a session for a guest and returns what the browser has to keep.
create function public.new_guest_session(p_member uuid, p_opened boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := gen_random_uuid()::text || gen_random_uuid()::text;
  v_expires timestamptz := now() + interval '90 days';
begin
  insert into public.guest_sessions (token_hash, member_id, expires_at, opened_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_member, v_expires,
    case when p_opened then now() end);
  return jsonb_build_object('status', 'joined', 'token', v_token, 'expires_at', v_expires,
    'bill_id', (select bill_id from public.bill_members where id = p_member));
end $$;

-- ---------------------------------------------------------------- guests with only a name
alter table public.guests alter column email drop not null;

-- Internal: two people with the same name on a bill could not be told apart.
create function public.check_new_guest_name(p_bill uuid, p_first text, p_last text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_name text := lower(trim(concat_ws(' ', trim(p_first), trim(p_last))));
begin
  if coalesce(trim(p_first), '') = '' then raise exception 'Please enter a name'; end if;
  if exists (
    select 1 from public.bill_members m
    left join public.guests g on g.id = m.guest_id
    left join public.profiles p on p.id = m.user_id
    where m.bill_id = p_bill and v_name = lower(trim(concat_ws(' ',
      coalesce(g.first_name, p.first_name), coalesce(g.last_name, p.last_name))))
  ) then
    raise exception 'Someone with that name is already on this bill. Add a last name or initial.';
  end if;
end $$;

-- Guests the host added who have not opened the bill yet, so that they can pick their name.
create or replace function public.check_invite(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'guests', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'first_name', g.first_name, 'last_name', g.last_name) order by m.created_at), '[]')
    from public.bill_members m join public.guests g on g.id = m.guest_id
    where m.bill_id = b.id
      and not public.guest_opened(m.id)))
  from public.bill_for_code(p_code) b
$$;

-- Joins as a new guest, or as one the host already added (p_guest).
create function public.join_by_name(
  p_code text, p_first_name text default null, p_last_name text default null,
  p_guest uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := public.bill_for_code(p_code);
  v_member uuid;
  v_guest uuid;
begin
  -- Serialises joins, so two people cannot take the same name.
  perform 1 from public.bills where id = b.id for update;
  if p_guest is not null then
    select m.id into v_member from public.bill_members m
    where m.bill_id = b.id and m.guest_id = p_guest
      and not public.guest_opened(m.id);
    if v_member is null then
      raise exception 'That name was already taken. Ask the host for your personal link.';
    end if;
  else
    perform public.check_new_guest_name(b.id, p_first_name, p_last_name);
    insert into public.guests (first_name, last_name)
    values (left(trim(p_first_name), 60), left(coalesce(trim(p_last_name), ''), 60))
    returning id into v_guest;
    insert into public.bill_members (bill_id, guest_id, role, member_type)
    values (b.id, v_guest, 'member', 'guest') returning id into v_member;
  end if;
  return public.new_guest_session(v_member);
end $$;

-- As before, but the session lasts 90 days and the last name is optional. Guests who
-- gave an email use this to get back in.
create or replace function public.join_as_guest(
  p_code text, p_email text, p_first_name text default null, p_last_name text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills := public.bill_for_code(p_code);
  v_email text := lower(trim(p_email));
  v_member uuid;
  v_guest uuid;
begin
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Please enter a valid email';
  end if;
  if public.email_has_account(v_email) then
    return jsonb_build_object('status', 'registered');
  end if;
  perform 1 from public.bills where id = b.id for update;
  select m.id into v_member
  from public.bill_members m join public.guests g on g.id = m.guest_id
  where m.bill_id = b.id and g.email = v_email
  limit 1;
  if v_member is null then
    if coalesce(trim(p_first_name), '') = '' then
      return jsonb_build_object('status', 'needs_name');
    end if;
    perform public.check_new_guest_name(b.id, p_first_name, p_last_name);
    insert into public.guests (first_name, last_name, email)
    values (left(trim(p_first_name), 60), left(coalesce(trim(p_last_name), ''), 60), v_email)
    returning id into v_guest;
    insert into public.bill_members (bill_id, guest_id, role, member_type)
    values (b.id, v_guest, 'member', 'guest') returning id into v_member;
  end if;
  return public.new_guest_session(v_member);
end $$;

-- As before, but only the first name is needed.
create or replace function public.add_guest(
  p_bill uuid, p_first_name text, p_last_name text default null, p_email text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := nullif(lower(trim(p_email)), '');
  v_guest uuid;
begin
  if not public.is_bill_host(p_bill) then raise exception 'Only the host can add members'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Invalid email';
  end if;
  if public.email_has_account(v_email) then
    raise exception 'This email belongs to a registered account. Add them as a registered user instead of a guest.';
  end if;
  if (select status from public.bills where id = p_bill for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  if exists (
    select 1 from public.bill_members m join public.guests g on g.id = m.guest_id
    where m.bill_id = p_bill and g.email = v_email
  ) then
    raise exception 'This guest is already in the bill.';
  end if;
  perform public.check_new_guest_name(p_bill, p_first_name, p_last_name);
  insert into public.guests (first_name, last_name, email, invited_by)
  values (left(trim(p_first_name), 60), left(coalesce(trim(p_last_name), ''), 60), v_email, auth.uid())
  returning id into v_guest;
  insert into public.bill_members (bill_id, guest_id, role, member_type)
  values (p_bill, v_guest, 'member', 'guest');
end $$;

-- A personal link for a guest: for one who lost theirs, or was added by the host.
create function public.guest_link(p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bill_members m
                 where m.id = p_member and m.guest_id is not null and public.is_bill_host(m.bill_id)) then
    raise exception 'Only the host can make a link for a guest';
  end if;
  return public.new_guest_session(p_member, false);
end $$;

-- The guest's browser calls this when it opens a personal link.
create function public.open_guest_link(p_token text) returns void
language sql security definer set search_path = '' as $$
  update public.guest_sessions set opened_at = now()
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and opened_at is null
$$;

-- ---------------------------------------------------------------- expenses
alter table public.expenses drop constraint expenses_split_type_check;
alter table public.expenses add constraint expenses_split_type_check
  check (split_type in ('equal', 'custom', 'items'));
-- created_by holds a profile id or a guest id, like paid_by.
-- details is only for 'items': what was ordered, by whom, and the service charge and tip.
alter table public.expenses
  add column created_by uuid default auth.uid(),
  add column details jsonb check (length(details::text) <= 60000),
  add constraint expenses_sane check (amount < 'NaN' and length(category) <= 40
    and expense_date between '2000-01-01' and '2100-01-01');
alter table public.expense_splits add constraint expense_splits_sane check (amount < 'NaN');
-- Expenses on archived bills are normally locked.
alter table public.expenses disable trigger check_expense;
update public.expenses e set created_by = b.host_id from public.bills b where b.id = e.bill_id;
alter table public.expenses enable trigger check_expense;

-- Saves an expense and its split together, so a lost connection cannot leave half of it.
-- p_expense: name, amount, paid_by, split_type, category, expense_date, notes, details
-- and splits [{user_id, amount}]. Anyone on the bill can add; the host and whoever added
-- it can change it. The browser may choose the id of a new expense (p_expense.id), so that
-- trying again after a lost reply updates the expense instead of adding it twice.
create function public.save_expense(
  p_bill uuid, p_expense jsonb, p_id uuid default null, p_token text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bill_viewer(p_bill, p_token);
  v_splits jsonb := p_expense -> 'splits';
  v_amount numeric := round((p_expense ->> 'amount')::numeric, 2);
  v_name text := trim(p_expense ->> 'name');
  v_type text := coalesce(p_expense ->> 'split_type', 'equal');
  v_id uuid;
begin
  if me is null then raise exception 'You are not on this bill'; end if;
  if (select status from public.bills where id = p_bill for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  if coalesce(v_name, '') = '' then raise exception 'Expense name is required'; end if;
  if v_amount is null or v_amount not between 0.01 and 9999999999.99 then
    raise exception 'Enter a valid amount';
  end if;
  if (p_expense ->> 'expense_date')::date not between '2000-01-01' and '2100-01-01' then
    raise exception 'Enter a valid date';
  end if;
  if v_type = 'items' and jsonb_typeof(p_expense -> 'details' -> 'items') is distinct from 'array' then
    raise exception 'Add at least one item';
  end if;
  if v_splits is null or jsonb_typeof(v_splits) <> 'array' or jsonb_array_length(v_splits) = 0
     or (select count(distinct (s ->> 'user_id')::uuid) <> count(*) from jsonb_array_elements(v_splits) s)
     or (select sum(round((s ->> 'amount')::numeric, 2)) from jsonb_array_elements(v_splits) s)
        is distinct from v_amount then
    raise exception 'The split must add up to the total';
  end if;

  if p_id is null and exists (
    select 1 from public.expenses
    where id = (p_expense ->> 'id')::uuid and bill_id = p_bill and created_by = me
  ) then
    p_id := (p_expense ->> 'id')::uuid;
  end if;

  if p_id is null then
    if (select count(*) from public.expenses where bill_id = p_bill) >= 500 then
      raise exception 'This bill has too many expenses. Please start a new one.';
    end if;
    insert into public.expenses (id, bill_id, name, amount, paid_by, split_type, category,
      expense_date, notes, details, created_by)
    values (coalesce((p_expense ->> 'id')::uuid, gen_random_uuid()), p_bill, v_name, v_amount, (p_expense ->> 'paid_by')::uuid, v_type,
      coalesce(p_expense ->> 'category', 'other'),
      coalesce((p_expense ->> 'expense_date')::date, (now() at time zone 'Asia/Manila')::date),
      p_expense ->> 'notes', case when v_type = 'items' then p_expense -> 'details' end, me)
    returning id into v_id;
  else
    update public.expenses set name = v_name, amount = v_amount,
      paid_by = (p_expense ->> 'paid_by')::uuid, split_type = v_type,
      category = coalesce(p_expense ->> 'category', 'other'),
      expense_date = coalesce((p_expense ->> 'expense_date')::date, expense_date),
      notes = p_expense ->> 'notes',
      details = case when v_type = 'items' then p_expense -> 'details' end
    where id = p_id and bill_id = p_bill and (created_by = me or public.is_bill_host(p_bill))
    returning id into v_id;
    if v_id is null then
      raise exception 'Only the host or the person who added this expense can change it';
    end if;
    delete from public.expense_splits where expense_id = v_id;
  end if;
  insert into public.expense_splits (expense_id, user_id, amount)
  select v_id, (s ->> 'user_id')::uuid, round((s ->> 'amount')::numeric, 2)
  from jsonb_array_elements(v_splits) s;
  return v_id;
end $$;

create function public.delete_expense(p_id uuid, p_token text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.expenses;
begin
  select * into e from public.expenses where id = p_id;
  if e.id is null or not (public.is_bill_host(e.bill_id)
     or coalesce(e.created_by = public.bill_viewer(e.bill_id, p_token), false)) then
    raise exception 'Only the host or the person who added this expense can delete it';
  end if;
  if (select status from public.bills where id = e.bill_id for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  delete from public.expenses where id = p_id;
end $$;

-- Puts someone who joined late into the equal splits made before they joined.
create function public.include_member(p_member uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  m public.bill_members;
  e record;
  v_person uuid;
  v_people uuid[];
  v_share numeric;
  v_count integer := 0;
begin
  select * into m from public.bill_members where id = p_member;
  if m.id is null or not public.is_bill_host(m.bill_id) then
    raise exception 'Only the host can do this';
  end if;
  if (select status from public.bills where id = m.bill_id for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  v_person := coalesce(m.user_id, m.guest_id);
  for e in select * from public.expenses x
           where x.bill_id = m.bill_id and x.split_type = 'equal' and x.created_at < m.created_at
             and not exists (select 1 from public.expense_splits s
                             where s.expense_id = x.id and s.user_id = v_person)
  loop
    select array_agg(user_id order by amount desc, user_id) || v_person into v_people
    from public.expense_splits where expense_id = e.id;
    v_share := trunc(e.amount / cardinality(v_people), 2);
    delete from public.expense_splits where expense_id = e.id;
    -- Leftover cents go to the first person, as in the app.
    insert into public.expense_splits (expense_id, user_id, amount)
    select e.id, p, case when n = 1 then e.amount - v_share * (cardinality(v_people) - 1) else v_share end
    from unnest(v_people) with ordinality as u (p, n);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------- pictures
-- Small pictures shrunk by the browser. Guests have no login, which rules out Storage.
create domain public.small_image as text
  check (length(value) <= 400000 and value ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$');

create table public.receipts (
  expense_id uuid primary key references public.expenses (id) on delete cascade,
  image public.small_image not null
);
-- Reached only through the functions below.
alter table public.receipts enable row level security;
revoke all on public.receipts from anon, authenticated;

create function public.get_receipt(p_expense uuid, p_token text default null) returns text
language sql stable security definer set search_path = '' as $$
  select r.image from public.receipts r join public.expenses e on e.id = r.expense_id
  where e.id = p_expense and public.bill_viewer(e.bill_id, p_token) is not null
$$;

-- p_image null removes the picture.
create function public.set_receipt(p_expense uuid, p_image text, p_token text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.expenses;
begin
  select * into e from public.expenses where id = p_expense;
  if e.id is null or not (public.is_bill_host(e.bill_id)
     or coalesce(e.created_by = public.bill_viewer(e.bill_id, p_token), false)) then
    raise exception 'Only the host or the person who added this expense can change it';
  end if;
  if (select status from public.bills where id = e.bill_id for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  if p_image is null then
    delete from public.receipts where expense_id = p_expense;
  else
    if (select count(*) from public.receipts r join public.expenses x on x.id = r.expense_id
        where x.bill_id = e.bill_id and x.id <> e.id) >= 50 then
      raise exception 'This bill already has 50 photos, which is the most it can hold.';
    end if;
    insert into public.receipts (expense_id, image) values (p_expense, p_image)
    on conflict (expense_id) do update set image = excluded.image;
  end if;
end $$;

-- ---------------------------------------------------------------- how to pay someone
alter table public.profiles
  add column gcash text check (gcash ~ '^[0-9 +()-]{0,20}$'),
  add column maya text check (maya ~ '^[0-9 +()-]{0,20}$'),
  add column pay_qr public.small_image;
grant update (gcash, maya, pay_qr) on public.profiles to authenticated;

-- Anybody can be added to a bill and be written into a debt without agreeing to it. So
-- being on a bill does not show your payment details there. Hosting it, joining it with
-- the code, adding an expense to it or pressing "Show my details" does.
alter table public.bill_members add column shares_pay boolean not null default false;
-- By column, so that a host cannot set shares_pay for others or sign expenses as them.
revoke insert on public.bill_members, public.expenses from anon, authenticated;
grant insert (bill_id, user_id, role, member_type) on public.bill_members to authenticated;
grant insert (bill_id, name, amount, paid_by, split_type, category, expense_date, notes)
  on public.expenses to authenticated;

create function public.share_pay(p_bill uuid) returns void
language sql security definer set search_path = '' as $$
  update public.bill_members set shares_pay = true
  where bill_id = p_bill and user_id = (select auth.uid())
$$;

-- As before, but joining with the code also shares payment details.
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
  perform public.share_pay(b.id);
  return b.id;
end $$;

-- Internal: whether someone agreed to show their payment details on a bill.
create function public.pay_shared(p_bill uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bill_members m
    where m.bill_id = p_bill and m.user_id = p_person and (m.role = 'host' or m.shares_pay
      or exists (select 1 from public.expenses e
                 where e.bill_id = p_bill and e.created_by = p_person)))
$$;

-- Internal: payment details are for their owner, and for someone who owes money on the
-- bill to a person who is owed and shares them. Only expenses added by that person or the
-- host count, so nobody can look by making up a debt.
create function public.can_see_pay(p_bill uuid, p_viewer uuid, p_person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with trusted as (
    select e.id, e.paid_by, e.amount
    from public.expenses e join public.bills b on b.id = e.bill_id
    where b.id = p_bill and e.created_by in (p_person, b.host_id)
  ), net as (
    select x.person, sum(x.amount) as total from (
      select paid_by as person, amount from trusted
      union all
      select s.user_id, -s.amount from public.expense_splits s join trusted t on t.id = s.expense_id
      union all
      select from_id, amount from public.payments where bill_id = p_bill
      union all
      select to_id, -amount from public.payments where bill_id = p_bill
    ) x group by x.person
  )
  select p_viewer = p_person or (public.pay_shared(p_bill, p_person)
    and exists (select 1 from net where person = p_viewer and total < 0)
    and exists (select 1 from net where person = p_person and total > 0))
$$;

create function public.get_pay_qr(p_bill uuid, p_person uuid, p_token text default null) returns text
language sql stable security definer set search_path = '' as $$
  select p.pay_qr from public.profiles p
  where p.id = p_person and public.can_see_pay(p_bill, public.bill_viewer(p_bill, p_token), p_person)
$$;

-- ---------------------------------------------------------------- the bill
-- As before, plus: created_by, details and has_receipt on expenses; joined_at, opened
-- and pay on members.
create or replace function public.get_bill(p_bill uuid, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_host boolean := public.is_bill_host(p_bill);
  v_viewer uuid := public.bill_viewer(p_bill, p_token);
begin
  if v_viewer is null then
    return null;
  end if;

  return jsonb_build_object(
    'bill', (select to_jsonb(b) from public.bills b where b.id = p_bill),
    'viewer_id', v_viewer,
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', y.id, 'from_id', y.from_id, 'to_id', y.to_id,
        'amount', y.amount, 'created_at', y.created_at) order by y.created_at desc), '[]')
      from public.payments y where y.bill_id = p_bill),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'role', m.role, 'member_type', m.member_type,
        'user_id', m.user_id, 'guest_id', m.guest_id, 'joined_at', m.created_at,
        'opened', m.user_id is not null or public.guest_opened(m.id),
        'shares_pay', case when m.user_id = v_viewer then public.pay_shared(p_bill, m.user_id) end,
        'pay', case when p.id is not null and (p.gcash <> '' or p.maya <> '' or p.pay_qr is not null)
            and public.can_see_pay(p_bill, v_viewer, p.id)
          then jsonb_build_object('gcash', p.gcash, 'maya', p.maya, 'has_qr', p.pay_qr is not null) end,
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
      select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'has_receipt', exists (select 1 from public.receipts r where r.expense_id = e.id),
        'expense_splits', (
          select coalesce(jsonb_agg(to_jsonb(s)), '[]')
          from public.expense_splits s where s.expense_id = e.id)
      ) order by e.created_at desc), '[]')
      from public.expenses e where e.bill_id = p_bill)
  );
end $$;

-- People from the caller's other bills who are not on this one yet, newest first.
-- Guests only come from bills the caller hosts.
create function public.recent_people(p_bill uuid)
returns table (user_id uuid, first_name text, last_name text, username text)
language sql stable security definer set search_path = '' as $$
  with on_bill as (
    select m.user_id, lower(trim(concat_ws(' ', g.first_name, g.last_name))) as guest_name
    from public.bill_members m left join public.guests g on g.id = m.guest_id
    where m.bill_id = p_bill
  ), seen as (
    select distinct on (coalesce(m.user_id::text, lower(trim(concat_ws(' ', g.first_name, g.last_name)))))
      m.user_id, coalesce(p.first_name, g.first_name) as first_name,
      coalesce(p.last_name, g.last_name) as last_name, p.username, m.created_at
    from public.bill_members mine
    join public.bills b on b.id = mine.bill_id
    join public.bill_members m on m.bill_id = b.id and m.user_id is distinct from mine.user_id
    left join public.profiles p on p.id = m.user_id
    left join public.guests g on g.id = m.guest_id
    where mine.user_id = (select auth.uid()) and b.id <> p_bill and public.is_bill_host(p_bill)
      and (m.user_id is not null or b.host_id = mine.user_id)
    order by coalesce(m.user_id::text, lower(trim(concat_ws(' ', g.first_name, g.last_name)))),
      m.created_at desc
  )
  select s.user_id, s.first_name, s.last_name, s.username from seen s
  where not exists (select 1 from on_bill o where o.user_id = s.user_id
    or (s.user_id is null and o.guest_name = lower(trim(concat_ws(' ', s.first_name, s.last_name)))))
  order by s.created_at desc limit 12
$$;

-- A new bill with the same people and no expenses.
create function public.copy_bill(p_bill uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_new uuid;
  m record;
  v_guest uuid;
begin
  if not public.is_bill_host(p_bill) then raise exception 'Only the host can copy this bill'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Bill name is required'; end if;
  insert into public.bills (name, code, host_id)
  values (trim(p_name), public.new_invite_code(), auth.uid()) returning id into v_new;
  for m in select x.user_id, g.first_name, g.last_name, g.email
           from public.bill_members x left join public.guests g on g.id = x.guest_id
           where x.bill_id = p_bill and x.role <> 'host' order by x.created_at, x.id
  loop
    v_guest := null;
    if m.user_id is null then
      insert into public.guests (first_name, last_name, email, invited_by)
      values (m.first_name, m.last_name, m.email, auth.uid()) returning id into v_guest;
    end if;
    insert into public.bill_members (bill_id, user_id, guest_id, role, member_type)
    values (v_new, m.user_id, v_guest, 'member',
      case when v_guest is null then 'registered' else 'guest' end);
  end loop;
  return v_new;
end $$;

create function public.leave_bill(p_bill uuid, p_token text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bill_viewer(p_bill, p_token);
begin
  if me is null then raise exception 'You are not on this bill'; end if;
  if public.is_bill_host(p_bill) then raise exception 'The host cannot leave. Delete the bill instead.'; end if;
  perform 1 from public.bills where id = p_bill for update;
  if exists (select 1 from public.expenses e left join public.expense_splits s on s.expense_id = e.id
             where e.bill_id = p_bill and me in (e.paid_by, s.user_id))
     or exists (select 1 from public.payments where bill_id = p_bill and me in (from_id, to_id)) then
    raise exception 'You are part of expenses on this bill, so you cannot leave it.';
  end if;
  delete from public.bill_members where bill_id = p_bill and me in (user_id, guest_id);
  delete from public.guests where id = me;
end $$;

create function public.delete_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_guests uuid[];
begin
  if not public.is_bill_host(p_bill) then raise exception 'Only the host can delete this bill'; end if;
  select array_agg(guest_id) into v_guests from public.bill_members
  where bill_id = p_bill and guest_id is not null;
  delete from public.bills where id = p_bill;
  delete from public.guests g where g.id = any (v_guests)
    and not exists (select 1 from public.bill_members m where m.guest_id = g.id);
end $$;

-- ---------------------------------------------------------------- who may call what
revoke execute on all functions in schema public from public;
revoke execute on function public.bill_viewer(uuid, text), public.new_guest_session(uuid, boolean),
  public.guest_opened(uuid), public.pay_shared(uuid, uuid), public.share_pay(uuid), public.open_guest_link(text),
  public.check_new_guest_name(uuid, text, text), public.can_see_pay(uuid, uuid, uuid),
  public.join_by_name(text, text, text, uuid), public.guest_link(uuid),
  public.save_expense(uuid, jsonb, uuid, text), public.delete_expense(uuid, text),
  public.include_member(uuid), public.get_receipt(uuid, text),
  public.set_receipt(uuid, text, text), public.get_pay_qr(uuid, uuid, text),
  public.recent_people(uuid), public.copy_bill(uuid, text),
  public.leave_bill(uuid, text), public.delete_bill(uuid) from anon, authenticated;
grant execute on function public.join_by_name(text, text, text, uuid), public.open_guest_link(text),
  public.save_expense(uuid, jsonb, uuid, text), public.delete_expense(uuid, text),
  public.get_receipt(uuid, text), public.set_receipt(uuid, text, text),
  public.get_pay_qr(uuid, uuid, text), public.leave_bill(uuid, text) to anon, authenticated;
grant execute on function public.share_pay(uuid), public.guest_link(uuid), public.include_member(uuid),
  public.recent_people(uuid), public.copy_bill(uuid, text), public.delete_bill(uuid) to authenticated;
