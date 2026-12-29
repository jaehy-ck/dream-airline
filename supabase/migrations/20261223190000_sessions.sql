-- Server sessions. The browser never receives the session token in JavaScript.
-- Apply after 20261223180000_student_id_range.sql.
-- Insert the server secret separately. Do not put the secret in this file.

create table if not exists private.sessions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists sessions_member_idx on private.sessions (member_id, expires_at desc);

revoke all on table private.sessions from public, anon, authenticated;

create or replace function private.session_server_ok(p_secret text)
returns boolean
language plpgsql
stable
security definer
set search_path = private
as $$
declare
  stored text;
begin
  select value into stored from private.auth_secrets where key = 'session_server_secret';
  return stored is not null
    and p_secret is not null
    and length(stored) = length(p_secret)
    and stored = p_secret;
end;
$$;

create or replace function private.hash_session_token(p_token text)
returns text
language sql
immutable
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

create or replace function private.issue_session(p_member public.members)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into private.sessions (member_id, token_hash, expires_at)
  values (p_member.id, private.hash_session_token(token), now() + interval '12 hours');

  return jsonb_build_object(
    'ok', true,
    'code', 'logged_in',
    'member', private.member_public(p_member),
    'session_token', token,
    'expires_at', (now() + interval '12 hours')
  );
end;
$$;

create or replace function private.attach_session(p_result jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  member_row public.members;
begin
  if coalesce((p_result->>'ok')::boolean, false) and p_result->>'code' = 'logged_in' then
    select * into member_row
    from public.members
    where id = (p_result->'member'->>'id')::uuid;
    if member_row.id is null then
      return jsonb_build_object('ok', false, 'code', 'not_found');
    end if;
    return private.issue_session(member_row);
  end if;
  return p_result;
end;
$$;

create or replace function public.auth_server_begin_login(p_secret text, p_student_id text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return private.attach_session(public.auth_begin_login(p_student_id, p_name));
end;
$$;

create or replace function public.auth_server_signup(
  p_secret text,
  p_student_id text,
  p_name text,
  p_birth_date text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return private.attach_session(public.auth_signup(p_student_id, p_name, p_birth_date, p_password));
end;
$$;

create or replace function public.auth_server_verify_member(
  p_secret text,
  p_student_id text,
  p_name text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return private.attach_session(public.auth_verify_member_password(p_student_id, p_name, p_password));
end;
$$;

create or replace function public.auth_server_verify_admin(
  p_secret text,
  p_student_id text,
  p_name text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return private.attach_session(public.auth_verify_admin_password(p_student_id, p_name, p_password));
end;
$$;

create or replace function public.auth_server_session(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  member_row public.members;
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;

  select m.* into member_row
  from private.sessions s
  join public.members m on m.id = s.member_id
  where s.token_hash = private.hash_session_token(p_token)
    and s.revoked_at is null
    and s.expires_at > now();

  if member_row.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;

  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(member_row));
end;
$$;

create or replace function public.auth_server_logout(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if not private.session_server_ok(p_secret) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_token is not null and p_token ~ '^[0-9a-f]{64}$' then
    update private.sessions
       set revoked_at = now()
     where token_hash = private.hash_session_token(p_token)
       and revoked_at is null;
  end if;
  return jsonb_build_object('ok', true, 'code', 'signed_out');
end;
$$;

-- The browser must not create or read sessions. Only the app server knows the secret.
revoke all on function private.session_server_ok(text) from public, anon, authenticated;
revoke all on function private.hash_session_token(text) from public, anon, authenticated;
revoke all on function private.issue_session(public.members) from public, anon, authenticated;
revoke all on function private.attach_session(jsonb) from public, anon, authenticated;

revoke all on function public.auth_begin_login(text, text) from public, anon, authenticated;
revoke all on function public.auth_signup(text, text, text, text) from public, anon, authenticated;
revoke all on function public.auth_verify_member_password(text, text, text) from public, anon, authenticated;
revoke all on function public.auth_verify_admin_password(text, text, text) from public, anon, authenticated;

revoke all on function public.auth_server_begin_login(text, text, text) from public;
revoke all on function public.auth_server_signup(text, text, text, text, text) from public;
revoke all on function public.auth_server_verify_member(text, text, text, text) from public;
revoke all on function public.auth_server_verify_admin(text, text, text, text) from public;
revoke all on function public.auth_server_session(text, text) from public;
revoke all on function public.auth_server_logout(text, text) from public;

grant execute on function public.auth_server_begin_login(text, text, text) to anon, authenticated;
grant execute on function public.auth_server_signup(text, text, text, text, text) to anon, authenticated;
grant execute on function public.auth_server_verify_member(text, text, text, text) to anon, authenticated;
grant execute on function public.auth_server_verify_admin(text, text, text, text) to anon, authenticated;
grant execute on function public.auth_server_session(text, text) to anon, authenticated;
grant execute on function public.auth_server_logout(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
