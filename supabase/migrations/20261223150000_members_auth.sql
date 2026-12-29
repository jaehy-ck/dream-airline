-- Dream Airline member authentication
-- Apply in the Supabase SQL editor or with the CLI.
-- Anon/authenticated clients cannot read hashes or change roles.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.auth_secrets (
  key text primary key,
  value text not null
);

insert into private.auth_secrets (key, value)
values ('birth_pepper', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'member_role') then
    create type public.member_role as enum ('user', 'admin');
  end if;
end
$$;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  student_id text not null unique,
  name text not null,
  birth_date_hash text not null,
  role public.member_role not null default 'user',
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists public.auth_attempts (
  id bigint generated always as identity primary key,
  student_id text not null,
  action text not null,
  success boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists auth_attempts_lookup_idx
  on public.auth_attempts (student_id, action, created_at desc);

alter table public.members enable row level security;
alter table public.auth_attempts enable row level security;

revoke all on table public.members from public, anon, authenticated;
revoke all on table public.auth_attempts from public, anon, authenticated;
revoke all on table private.auth_secrets from public, anon, authenticated;

create or replace function private.birth_payload(p_birth date)
returns text
language plpgsql
security definer
set search_path = private
as $$
declare
  pepper text;
begin
  select value into pepper from private.auth_secrets where key = 'birth_pepper';
  if pepper is null then
    raise exception 'birth pepper is not configured';
  end if;
  return encode(extensions.hmac(to_char(p_birth, 'YYYY-MM-DD'), pepper, 'sha256'), 'hex');
end;
$$;

create or replace function private.hash_birth_date(p_birth date)
returns text
language sql
security definer
set search_path = public, private
as $$
  select extensions.crypt(private.birth_payload(p_birth), extensions.gen_salt('bf', 10));
$$;

create or replace function private.verify_birth_date(p_birth date, p_hash text)
returns boolean
language sql
security definer
set search_path = public, private
as $$
  select extensions.crypt(private.birth_payload(p_birth), p_hash) = p_hash;
$$;

create or replace function private.normalize_student_id(p_student_id text)
returns text
language sql
immutable
as $$
  select nullif(btrim(p_student_id), '');
$$;

create or replace function private.normalize_name(p_name text)
returns text
language sql
immutable
as $$
  select nullif(regexp_replace(btrim(p_name), '\s+', ' ', 'g'), '');
$$;

create or replace function private.parse_birth_date(p_birth text)
returns date
language plpgsql
immutable
as $$
declare
  parsed date;
begin
  if p_birth is null or p_birth !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  begin
    parsed := to_date(p_birth, 'YYYY-MM-DD');
  exception
    when others then
      return null;
  end;
  if to_char(parsed, 'YYYY-MM-DD') <> p_birth then
    return null;
  end if;
  if parsed < date '1900-01-01' or parsed > current_date then
    return null;
  end if;
  return parsed;
end;
$$;

create or replace function private.is_rate_limited(p_student_id text, p_action text)
returns boolean
language sql
stable
set search_path = public
as $$
  select count(*) >= 5
  from public.auth_attempts
  where student_id = p_student_id
    and action = p_action
    and success = false
    and created_at > now() - interval '10 minutes';
$$;

create or replace function private.record_attempt(
  p_student_id text,
  p_action text,
  p_success boolean
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.auth_attempts (student_id, action, success)
  values (p_student_id, p_action, p_success);
$$;

create or replace function private.member_public(p_member public.members)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_member.id,
    'student_id', p_member.student_id,
    'name', p_member.name,
    'role', p_member.role,
    'created_at', p_member.created_at,
    'last_login_at', p_member.last_login_at
  );
$$;

create or replace function public.auth_begin_login(p_student_id text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_student_id text := private.normalize_student_id(p_student_id);
  member_name text := private.normalize_name(p_name);
  existing public.members;
begin
  if v_student_id is null or v_student_id !~ '^[0-9]{1,20}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_student');
  end if;
  if member_name is null or char_length(member_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  -- Serialize attempts per student so parallel requests cannot bypass the limit.
  perform pg_advisory_xact_lock(hashtextextended(v_student_id, 0));
  if private.is_rate_limited(v_student_id, 'login') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  select * into existing from public.members where members.student_id = v_student_id;
  if existing.id is null then
    perform private.record_attempt(v_student_id, 'login', true);
    return jsonb_build_object('ok', true, 'code', 'not_found');
  end if;

  if lower(existing.name) <> lower(member_name) then
    perform private.record_attempt(v_student_id, 'login', false);
    return jsonb_build_object('ok', false, 'code', 'name_mismatch');
  end if;

  if existing.role = 'admin' then
    perform private.record_attempt(v_student_id, 'login', true);
    return jsonb_build_object('ok', true, 'code', 'admin_required');
  end if;

  update public.members
     set last_login_at = now()
   where id = existing.id
   returning * into existing;

  perform private.record_attempt(v_student_id, 'login', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(existing));
end;
$$;

create or replace function public.auth_signup(p_student_id text, p_name text, p_birth_date text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_student_id text := private.normalize_student_id(p_student_id);
  member_name text := private.normalize_name(p_name);
  birth date := private.parse_birth_date(p_birth_date);
  created public.members;
begin
  if v_student_id is null or v_student_id !~ '^[0-9]{1,20}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_student');
  end if;
  if member_name is null or char_length(member_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if birth is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_birth');
  end if;
  -- Serialize attempts per student so parallel requests cannot bypass the limit.
  perform pg_advisory_xact_lock(hashtextextended(v_student_id, 0));
  if private.is_rate_limited(v_student_id, 'signup') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  if exists (select 1 from public.members where members.student_id = v_student_id) then
    perform private.record_attempt(v_student_id, 'signup', false);
    return jsonb_build_object('ok', false, 'code', 'duplicate');
  end if;

  begin
    insert into public.members (student_id, name, birth_date_hash, role, last_login_at)
    values (v_student_id, member_name, private.hash_birth_date(birth), 'user', now())
    returning * into created;
  exception
    when unique_violation then
      perform private.record_attempt(v_student_id, 'signup', false);
      return jsonb_build_object('ok', false, 'code', 'duplicate');
  end;

  perform private.record_attempt(v_student_id, 'signup', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(created));
end;
$$;

create or replace function public.auth_verify_admin(p_student_id text, p_name text, p_birth_date text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_student_id text := private.normalize_student_id(p_student_id);
  member_name text := private.normalize_name(p_name);
  birth date := private.parse_birth_date(p_birth_date);
  existing public.members;
begin
  if v_student_id is null or v_student_id !~ '^[0-9]{1,20}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_student');
  end if;
  if member_name is null or char_length(member_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if birth is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_birth');
  end if;
  -- Serialize attempts per student so parallel requests cannot bypass the limit.
  perform pg_advisory_xact_lock(hashtextextended(v_student_id, 0));
  if private.is_rate_limited(v_student_id, 'admin') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  select * into existing from public.members where members.student_id = v_student_id;
  if existing.id is null or existing.role <> 'admin' or lower(existing.name) <> lower(member_name) then
    perform private.record_attempt(v_student_id, 'admin', false);
    return jsonb_build_object('ok', false, 'code', 'birth_mismatch');
  end if;

  if not private.verify_birth_date(birth, existing.birth_date_hash) then
    perform private.record_attempt(v_student_id, 'admin', false);
    return jsonb_build_object('ok', false, 'code', 'birth_mismatch');
  end if;

  update public.members
     set last_login_at = now()
   where id = existing.id
   returning * into existing;

  perform private.record_attempt(v_student_id, 'admin', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(existing));
end;
$$;

-- Service-role / dashboard only. Never grant to anon.
create or replace function public.promote_member_to_admin(p_student_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  updated public.members;
begin
  update public.members
     set role = 'admin'
   where student_id = private.normalize_student_id(p_student_id)
   returning * into updated;

  if updated.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'code', 'promoted', 'member', private.member_public(updated));
end;
$$;

revoke all on function public.auth_begin_login(text, text) from public;
revoke all on function public.auth_signup(text, text, text) from public;
revoke all on function public.auth_verify_admin(text, text, text) from public;
-- Supabase grants new public functions to anon/authenticated by default, so revoke them by name.
revoke all on function public.promote_member_to_admin(text) from public, anon, authenticated;
revoke all on function private.birth_payload(date) from public, anon, authenticated;
revoke all on function private.hash_birth_date(date) from public, anon, authenticated;
revoke all on function private.verify_birth_date(date, text) from public, anon, authenticated;

grant execute on function public.auth_begin_login(text, text) to anon, authenticated;
grant execute on function public.auth_signup(text, text, text) to anon, authenticated;
grant execute on function public.auth_verify_admin(text, text, text) to anon, authenticated;
