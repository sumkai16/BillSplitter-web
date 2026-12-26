-- Rebuilt from the queries in src/ after the original Supabase project was deleted.
-- Column names and relations match the app; types, constraints and policies are a
-- reconstruction, not a dump of the original database.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  nickname text,
  username text unique,
  email text unique,
  account_type text not null default 'standard'
    check (account_type in ('guest', 'standard', 'premium')),
  created_at timestamptz not null default now()
);

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  host_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now()
);

create table public.bill_members (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete cascade,
  role text not null default 'member' check (role in ('host', 'member')),
  member_type text not null check (member_type in ('registered', 'guest')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(user_id, guest_id) = 1),
  unique (bill_id, user_id),
  unique (bill_id, guest_id)
);

-- paid_by and expense_splits.user_id hold either a profile id or a guest id,
-- so neither can carry a foreign key.
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  paid_by uuid not null,
  split_type text not null default 'equal' check (split_type in ('equal', 'custom')),
  category text not null default 'other',
  expense_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

create table public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  user_id uuid not null,
  amount numeric(12, 2) not null check (amount >= 0)
);

create index on public.bills (host_id);
create index on public.expenses (bill_id);
create index on public.expense_splits (expense_id);

-- Registration passes the profile fields as auth metadata.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, first_name, last_name, nickname, username)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    new.raw_user_meta_data ->> 'nickname',
    lower(new.raw_user_meta_data ->> 'username')
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_bill_host(bill uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bills where id = bill and host_id = (select auth.uid())
  )
$$;

alter table public.profiles enable row level security;
alter table public.guests enable row level security;
alter table public.bills enable row level security;
alter table public.bill_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

-- WARNING: guests use the anon key with no login, and the app looks up profiles,
-- guests and bills before sign-in, so reads have to be open to anon. Anybody with
-- the anon key can therefore read every email and bill. Fix this in the app (for
-- example with RPCs keyed on the invite code) before using this in production.
create policy "read" on public.profiles for select using (true);
create policy "read" on public.guests for select using (true);
create policy "read" on public.bills for select using (true);
create policy "read" on public.bill_members for select using (true);
create policy "read" on public.expenses for select using (true);
create policy "read" on public.expense_splits for select using (true);

create policy "update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "add guest" on public.guests for insert
  with check (invited_by is null or invited_by = (select auth.uid()));

create policy "host creates" on public.bills for insert to authenticated
  with check (host_id = (select auth.uid()));
create policy "host updates" on public.bills for update to authenticated
  using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));

create policy "host adds" on public.bill_members for insert to authenticated
  with check (public.is_bill_host(bill_id));
create policy "guest joins" on public.bill_members for insert
  with check (member_type = 'guest' and role = 'member');
create policy "guest refreshes" on public.bill_members for update
  using (member_type = 'guest') with check (member_type = 'guest' and role = 'member');
create policy "host removes" on public.bill_members for delete to authenticated
  using (public.is_bill_host(bill_id));

create policy "host writes" on public.expenses for all to authenticated
  using (public.is_bill_host(bill_id)) with check (public.is_bill_host(bill_id));
create policy "host writes" on public.expense_splits for all to authenticated
  using (exists (select 1 from public.expenses e
                 where e.id = expense_id and public.is_bill_host(e.bill_id)))
  with check (exists (select 1 from public.expenses e
                      where e.id = expense_id and public.is_bill_host(e.bill_id)));

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant select on all tables in schema public to anon, authenticated;
grant insert on public.guests, public.bill_members to anon, authenticated;
grant insert, update, delete on public.expenses, public.expense_splits to authenticated;
grant insert on public.bills to authenticated;
grant delete on public.bill_members to authenticated;
-- Column-level updates: users cannot make themselves premium, and guests can only
-- refresh their session expiry.
revoke update on public.profiles, public.bills, public.bill_members from anon, authenticated;
grant update (first_name, last_name, nickname, username, email) on public.profiles to authenticated;
grant update (name, status) on public.bills to authenticated;
grant update (expires_at) on public.bill_members to anon, authenticated;
