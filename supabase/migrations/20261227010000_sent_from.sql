-- Payments sent from someone else's account, and no payment saved twice.

-- "Dray paid Rica using Axcee's Maya": from_id is Dray, to_id is Rica, via_id is Axcee.
-- via_owed: Axcee covered it, so Dray owes Axcee instead. False: Dray already paid Axcee back.
-- All three are empty when the payer used their own account, like every earlier payment.
alter table public.payments
  add column via_id uuid,
  add column via_method text check (via_method in ('maya', 'gcash', 'bank', 'cash')),
  add column via_owed boolean,
  add constraint payments_via_complete check (
    (via_id is null) = (via_method is null) and (via_id is null) = (via_owed is null)),
  add constraint payments_via_other_person check (via_id not in (from_id, to_id));

-- As before, but a covered payment counts for the person whose account sent it.
create or replace function public.bill_net(p_bill uuid) returns table (person uuid, net numeric)
language sql stable security definer set search_path = '' as $$
  select x.person, sum(x.amount) from (
    select paid_by as person, amount from public.expenses where bill_id = p_bill
    union all
    select s.user_id, -s.amount
    from public.expense_splits s join public.expenses e on e.id = s.expense_id
    where e.bill_id = p_bill
    union all
    select case when via_owed then via_id else from_id end, amount
    from public.payments where bill_id = p_bill
    union all
    select to_id, -amount from public.payments where bill_id = p_bill
  ) x group by x.person
$$;

-- As before. A covered payment does not open the sender's payment details, because the
-- payer can record one alone and nobody may look by making up a debt.
create or replace function public.can_see_pay(p_bill uuid, p_viewer uuid, p_person uuid) returns boolean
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
      select from_id, amount from public.payments where bill_id = p_bill and via_owed is not true
      union all
      select to_id, -amount from public.payments where bill_id = p_bill
    ) x group by x.person
  )
  select p_viewer = p_person or (public.pay_shared(p_bill, p_person)
    and exists (select 1 from net where person = p_viewer and total < 0)
    and exists (select 1 from net where person = p_person and total > 0))
$$;

-- As before, plus the person whose account sent the money.
drop function public.can_mark_payment(uuid, uuid, uuid);
create function public.can_mark_payment(p_bill uuid, p_from uuid, p_to uuid, p_via uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_bill_member(p_bill) and (
    (select auth.uid()) in (p_from, p_to, p_via)
    or (public.is_bill_host(p_bill) and exists (
      select 1 from public.bill_members where bill_id = p_bill and guest_id in (p_from, p_to, p_via)))
  )
$$;

-- p_already_paid is what the form showed as paid between these two people. When it no longer
-- matches, the payment was saved before: by a retry, or by the other person.
drop function public.record_payment(uuid, uuid, uuid, numeric);
create function public.record_payment(p_bill uuid, p_from uuid, p_to uuid, p_amount numeric,
  p_already_paid numeric default null, p_via uuid default null, p_via_method text default null,
  p_via_owed boolean default true)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric := round(p_amount, 2);
  v_owed numeric;
begin
  if not coalesce(public.can_mark_payment(p_bill, p_from, p_to, p_via), false) then
    raise exception 'Only the person who paid or was paid can mark this';
  end if;
  -- Locking the bill means a double click cannot record the same payment twice.
  if (select status from public.bills where id = p_bill for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  if p_via is not null and (p_via in (p_from, p_to) or not exists (
      select 1 from public.bill_members where bill_id = p_bill and p_via in (user_id, guest_id))) then
    raise exception 'Choose someone else on this bill as the sender';
  end if;
  if p_via is not null and coalesce(p_via_method not in ('maya', 'gcash', 'bank', 'cash'), true) then
    raise exception 'Choose how the money was sent';
  end if;
  select least(
    -coalesce((select net from public.bill_net(p_bill) where person = p_from), 0),
    coalesce((select net from public.bill_net(p_bill) where person = p_to), 0)
  ) into v_owed;
  if v_amount is null or v_amount <= 0 or v_amount > v_owed
    or round(p_already_paid, 2) <> (
      select coalesce(sum(amount), 0) from public.payments
      where bill_id = p_bill and from_id = p_from and to_id = p_to) then
    raise exception 'The balances have changed. Please check them and try again.';
  end if;
  insert into public.payments (bill_id, from_id, to_id, amount, via_id, via_method, via_owed)
  values (p_bill, p_from, p_to, v_amount, p_via,
    case when p_via is not null then p_via_method end,
    case when p_via is not null then coalesce(p_via_owed, true) end);
end $$;

create or replace function public.undo_payment(p_payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  y public.payments;
begin
  select * into y from public.payments where id = p_payment;
  if y.id is null or not coalesce(public.can_mark_payment(y.bill_id, y.from_id, y.to_id, y.via_id), false) then
    raise exception 'Only the person who paid or was paid can undo this';
  end if;
  if (select status from public.bills where id = y.bill_id for update) <> 'active' then
    raise exception 'This bill is archived';
  end if;
  delete from public.payments where id = p_payment;
end $$;

-- As before, plus whose account sent each payment.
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
        'amount', y.amount, 'created_at', y.created_at,
        'via_id', y.via_id, 'via_method', y.via_method, 'via_owed', y.via_owed) order by y.created_at desc), '[]')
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

-- As before, counting the person whose account sent a payment.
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
             where bill_id = m.bill_id and coalesce(m.user_id, m.guest_id) in (from_id, to_id, via_id)) then
    raise exception 'Cannot remove a member with recorded payments';
  end if;
  delete from public.bill_members where id = p_member;
  update public.bills set code = public.new_invite_code() where id = m.bill_id;
end $$;

create or replace function public.leave_bill(p_bill uuid, p_token text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.bill_viewer(p_bill, p_token);
begin
  if me is null then raise exception 'You are not on this bill'; end if;
  if public.is_bill_host(p_bill) then raise exception 'The host cannot leave. Delete the bill instead.'; end if;
  perform 1 from public.bills where id = p_bill for update;
  if exists (select 1 from public.expenses e left join public.expense_splits s on s.expense_id = e.id
             where e.bill_id = p_bill and me in (e.paid_by, s.user_id))
     or exists (select 1 from public.payments where bill_id = p_bill and me in (from_id, to_id, via_id)) then
    raise exception 'You are part of expenses on this bill, so you cannot leave it.';
  end if;
  delete from public.bill_members where bill_id = p_bill and me in (user_id, guest_id);
  delete from public.guests where id = me;
end $$;

-- New functions start out open to everyone on Supabase, so close them first.
revoke execute on function public.can_mark_payment(uuid, uuid, uuid, uuid),
  public.record_payment(uuid, uuid, uuid, numeric, numeric, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function
  public.record_payment(uuid, uuid, uuid, numeric, numeric, uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
