alter table public.users
  add column if not exists email_verified boolean not null default true,
  add column if not exists session_version integer not null default 0;

create table if not exists public.auth_otp_challenges (
  challenge_id bigint generated always as identity primary key,
  email text not null,
  purpose text not null check (purpose in ('signup', 'password_reset')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  consumed_at timestamptz,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists auth_otp_email_purpose_created_idx
  on public.auth_otp_challenges (email, purpose, created_at desc);
create index if not exists auth_otp_email_created_idx
  on public.auth_otp_challenges (email, created_at desc);
create index if not exists auth_otp_ip_created_idx
  on public.auth_otp_challenges (ip_hash, created_at desc);

alter table public.auth_otp_challenges enable row level security;
revoke all on table public.auth_otp_challenges from public, anon, authenticated;
grant all on table public.auth_otp_challenges to service_role;

create or replace function public.create_auth_otp(
  p_email text,
  p_purpose text,
  p_code_hash text,
  p_expires_at timestamptz,
  p_ip_hash text
)
returns table (result text, retry_after_seconds integer)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_email_lock bigint;
  v_ip_lock bigint;
  v_email_count integer;
  v_ip_count integer;
  v_email_oldest timestamptz;
  v_ip_oldest timestamptz;
  v_latest timestamptz;
begin
  if p_purpose not in ('signup', 'password_reset') then
    raise exception 'Invalid OTP purpose';
  end if;

  v_email_lock := hashtextextended('email:' || p_email, 0);
  v_ip_lock := hashtextextended('ip:' || p_ip_hash, 0);
  if v_email_lock < v_ip_lock then
    perform pg_advisory_xact_lock(v_email_lock);
    perform pg_advisory_xact_lock(v_ip_lock);
  else
    perform pg_advisory_xact_lock(v_ip_lock);
    perform pg_advisory_xact_lock(v_email_lock);
  end if;

  select count(*)::integer, min(created_at)
    into v_email_count, v_email_oldest
    from public.auth_otp_challenges
    where email = p_email and created_at > now() - interval '1 hour';

  if v_email_count >= 5 then
    return query select 'email_limit'::text,
      greatest(1, ceil(extract(epoch from (v_email_oldest + interval '1 hour' - now())))::integer);
    return;
  end if;

  select count(*)::integer, min(created_at)
    into v_ip_count, v_ip_oldest
    from public.auth_otp_challenges
    where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';

  if v_ip_count >= 20 then
    return query select 'ip_limit'::text,
      greatest(1, ceil(extract(epoch from (v_ip_oldest + interval '1 hour' - now())))::integer);
    return;
  end if;

  select created_at into v_latest
    from public.auth_otp_challenges
    where email = p_email and purpose = p_purpose
    order by created_at desc
    limit 1;

  if v_latest is not null and v_latest > now() - interval '60 seconds' then
    return query select 'cooldown'::text,
      greatest(1, ceil(extract(epoch from (v_latest + interval '60 seconds' - now())))::integer);
    return;
  end if;

  update public.auth_otp_challenges
    set consumed_at = now()
    where email = p_email and purpose = p_purpose and consumed_at is null;

  insert into public.auth_otp_challenges
    (email, purpose, code_hash, expires_at, ip_hash)
    values (p_email, p_purpose, p_code_hash, p_expires_at, p_ip_hash);

  return query select 'created'::text, 60;
end;
$$;

create or replace function public.consume_auth_otp(
  p_email text,
  p_purpose text,
  p_code_hash text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_challenge public.auth_otp_challenges%rowtype;
begin
  select * into v_challenge
    from public.auth_otp_challenges
    where email = p_email
      and purpose = p_purpose
      and consumed_at is null
    order by created_at desc
    limit 1
    for update;

  if not found then
    return 'missing';
  end if;

  if v_challenge.expires_at <= now() then
    update public.auth_otp_challenges
      set consumed_at = now()
      where challenge_id = v_challenge.challenge_id;
    return 'expired';
  end if;

  if v_challenge.attempts >= 5 then
    update public.auth_otp_challenges
      set consumed_at = now()
      where challenge_id = v_challenge.challenge_id;
    return 'attempts_exhausted';
  end if;

  if v_challenge.code_hash = p_code_hash then
    update public.auth_otp_challenges
      set consumed_at = now()
      where challenge_id = v_challenge.challenge_id;
    return 'valid';
  end if;

  update public.auth_otp_challenges
    set attempts = attempts + 1,
        consumed_at = case when attempts + 1 >= 5 then now() else null end
    where challenge_id = v_challenge.challenge_id;

  if v_challenge.attempts + 1 >= 5 then
    return 'attempts_exhausted';
  end if;
  return 'invalid';
end;
$$;

revoke all on function public.create_auth_otp(text, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.create_auth_otp(text, text, text, timestamptz, text)
  to service_role;

revoke all on function public.consume_auth_otp(text, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_auth_otp(text, text, text)
  to service_role;
