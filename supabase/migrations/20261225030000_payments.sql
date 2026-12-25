-- Marking debts as paid, and balances for the dashboard.

-- Like expenses.paid_by, from_id and to_id hold a profile id or a guest id.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  from_id uuid not null,
  to_id uuid not null,
  amount numeric(12, 2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create index on public.payments (bill_id);
-- Reached only through the functions below.
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;

-- Internal: what each person is owed (positive) or owes (negative) on a bill.
create function public.bill_net(p_bill uuid) returns table (person uuid, net numeric)
language sql stable security definer set search_path = '' as $$
  select x.person, sum(x.amount) from (
    select paid_by as person, amount from public.expenses where bill_id = p_bill
    union all
    select s.user_id, -s.amount
    from public.expense_splits s join public.expenses e on e.id = s.expense_id
    where e.bill_id = p_bill
    union all
    select from_id, amount from public.payments where bill_id = p_bill
    union all
    select to_id, -amount from public.payments where bill_id = p_bill
  ) x group by x.person
$$;

-- Internal: the payer or the receiver may mark a payment. Guests are view-only, so the
-- host does it for them.
create function public.can_mark_payment(p_bill uuid, p_from uuid, p_to uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_bill_member(p_bill) and (
    (select auth.uid()) in (p_from, p_to)
    or (public.is_bill_host(p_bill) and exists (
      select 1 from public.bill_members where bill_id = p_bill and guest_id in (p_from, p_to)))
  )
$$;

create function public.record_payment(p_bill uuid, p_from uuid, p_to uuid, p_amount numeric)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric := round(p_amount, 2);
  v_owed numeric;
begin
  if not coalesce(public.can_mark_payment(p_bill, p_from, p_to), false) then
    raise exception 'Only the person who paid or was paid can mark this';
  end if;
  -- Locking the bill means a double click cannot record the same payment twice.
  if (select status from public.bills where id = p_bill for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  select least(
    -coalesce((select net from public.bill_net(p_bill) where person = p_from), 0),
    coalesce((select net from public.bill_net(p_bill) where person = p_to), 0)
  ) into v_owed;
  if v_amount is null or v_amount <= 0 or v_amount > v_owed then
    raise exception 'The balances have changed. Please check them and try again.';
  end if;
  insert into public.payments (bill_id, from_id, to_id, amount)
  values (p_bill, p_from, p_to, v_amount);
end $$;

create function public.undo_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  y public.payments;
begin
  select * into y from public.payments where id = p_payment;
  if y.id is null or not coalesce(public.can_mark_payment(y.bill_id, y.from_id, y.to_id), false) then
    raise exception 'Only the person who paid or was paid can undo this';
  end if;
  if (select status from public.bills where id = y.bill_id for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  delete from public.payments where id = p_payment;
end $$;

-- The dashboard: every active bill the caller is on, with their own balance.
create function public.my_bills() returns table (
  id uuid, name text, host_id uuid, status text, created_at timestamptz,
  member_count bigint, total numeric, net numeric)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.host_id, b.status, b.created_at,
    (select count(*) from public.bill_members c where c.bill_id = b.id),
    (select coalesce(sum(e.amount), 0) from public.expenses e where e.bill_id = b.id),
    coalesce((select n.net from public.bill_net(b.id) n where n.person = m.user_id), 0)
  from public.bill_members m join public.bills b on b.id = m.bill_id
  where m.user_id = (select auth.uid()) and b.status = 'active'
  order by b.created_at desc
$$;

-- As before, plus payments and which member is looking.
create or replace function public.get_bill(p_bill uuid, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_host boolean := public.is_bill_host(p_bill);
  v_viewer uuid;
begin
  if v_host or public.is_bill_member(p_bill) then
    v_viewer := auth.uid();
  else
    select m.guest_id into v_viewer
    from public.guest_sessions s join public.bill_members m on m.id = s.member_id
    where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
      and s.expires_at > now() and m.bill_id = p_bill;
  end if;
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

-- As before, plus the check for recorded payments.
create or replace function public.remove_member(p_member uuid) returns void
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
  if exists (select 1 from public.payments
             where bill_id = m.bill_id and coalesce(m.user_id, m.guest_id) in (from_id, to_id)) then
    raise exception 'Cannot remove a member with recorded payments';
  end if;
  delete from public.bill_members where id = p_member;
  update public.bills set code = public.new_invite_code() where id = m.bill_id;
end $$;

revoke execute on function public.bill_net(uuid), public.can_mark_payment(uuid, uuid, uuid),
  public.record_payment(uuid, uuid, uuid, numeric), public.undo_payment(uuid),
  public.my_bills() from public, anon, authenticated;
grant execute on function public.record_payment(uuid, uuid, uuid, numeric),
  public.undo_payment(uuid), public.my_bills() to authenticated;
