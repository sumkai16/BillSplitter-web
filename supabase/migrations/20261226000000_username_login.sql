-- Signing in with a username. Supabase only knows emails, so the app first asks for the
-- email behind a username. It is given out only together with the right password.

-- "@" tells an email from a username on the login form, so usernames cannot contain it.
create or replace function public.clean_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.username := coalesce(
    nullif(left(lower(regexp_replace(new.username, '[@\s]', '', 'g')), 30), ''),
    'user' || left(new.id::text, 8));
  new.first_name := left(trim(new.first_name), 60);
  new.last_name := left(trim(new.last_name), 60);
  new.nickname := left(trim(new.nickname), 60);
  return new;
end $$;
update public.profiles set username = username;

-- Wrong passwords of the last 15 minutes, to stop guessing.
create table public.login_failures (
  user_id uuid not null references public.profiles (id) on delete cascade,
  ip text,
  failed_at timestamptz not null default now()
);
create index on public.login_failures (user_id);
create index on public.login_failures (ip);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from anon, authenticated;

create function public.email_for_login(p_username text, p_password text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  -- Set by Supabase's network edge. Missing when running locally.
  v_ip text := nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip';
  v_id uuid;
  v_email text;
  v_hash text;
begin
  select u.id, u.email, u.encrypted_password into v_id, v_email, v_hash
  from public.profiles p join auth.users u on u.id = p.id
  where p.username = lower(trim(p_username));
  if v_id is null or p_password is null then
    return null;
  end if;

  -- One at a time per account, so parallel guesses are all counted.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  delete from public.login_failures where failed_at < now() - interval '15 minutes';
  if (select count(*) from public.login_failures where user_id = v_id) >= 10
     or (select count(*) from public.login_failures where ip = v_ip) >= 30 then
    raise exception 'Too many tries. Wait 15 minutes, or sign in with your email.';
  end if;

  if v_hash <> '' and extensions.crypt(p_password, v_hash) = v_hash then
    delete from public.login_failures where user_id = v_id;
    return v_email;
  end if;
  -- Returns instead of raising, because an exception would undo this insert.
  insert into public.login_failures (user_id, ip) values (v_id, v_ip);
  return null;
end $$;

revoke execute on function public.email_for_login(text, text) from public, anon, authenticated;
grant execute on function public.email_for_login(text, text) to anon, authenticated;
