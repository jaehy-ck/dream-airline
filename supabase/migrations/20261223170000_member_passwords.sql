-- Members set a password at sign-up and enter it when signing in.
-- Apply after 20261223160000_admin_passwords.sql.

alter table public.members add column if not exists password_hash text;

create or replace function private.member_password_payload(p_password text)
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
    raise exception 'auth pepper is not configured';
  end if;
  return encode(extensions.hmac('member:' || p_password, pepper, 'sha256'), 'hex');
end;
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

  if existing.password_hash is not null then
    perform private.record_attempt(v_student_id, 'login', true);
    return jsonb_build_object('ok', true, 'code', 'password_required');
  end if;

  -- Members who joined before passwords existed still sign in with ID and name.
  update public.members
     set last_login_at = now()
   where id = existing.id
   returning * into existing;

  perform private.record_attempt(v_student_id, 'login', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(existing));
end;
$$;

-- The version without a password must not stay callable.
drop function if exists public.auth_signup(text, text, text);

create or replace function public.auth_signup(p_student_id text, p_name text, p_birth_date text, p_password text)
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
  if p_password is null or char_length(p_password) not between 4 and 72 then
    return jsonb_build_object('ok', false, 'code', 'weak_password');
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
    insert into public.members (student_id, name, birth_date_hash, password_hash, role, last_login_at)
    values (v_student_id, member_name, private.hash_birth_date(birth),
      extensions.crypt(private.member_password_payload(p_password), extensions.gen_salt('bf', 10)), 'user', now())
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

create or replace function public.auth_verify_member_password(p_student_id text, p_name text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_student_id text := private.normalize_student_id(p_student_id);
  v_name text := private.normalize_name(p_name);
  existing public.members;
begin
  if v_student_id is null or v_student_id !~ '^[0-9]{1,20}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_student');
  end if;
  if v_name is null or char_length(v_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if p_password is null or char_length(p_password) not between 1 and 72 then
    return jsonb_build_object('ok', false, 'code', 'invalid_password');
  end if;

  -- Serialize attempts per student so parallel requests cannot bypass the limit.
  perform pg_advisory_xact_lock(hashtextextended(v_student_id, 0));
  if private.is_rate_limited(v_student_id, 'password') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  select * into existing from public.members where members.student_id = v_student_id;
  if existing.id is null
     or existing.role <> 'user'
     or existing.password_hash is null
     or lower(existing.name) <> lower(v_name)
     or extensions.crypt(private.member_password_payload(p_password), existing.password_hash)
        <> existing.password_hash then
    perform private.record_attempt(v_student_id, 'password', false);
    return jsonb_build_object('ok', false, 'code', 'password_mismatch');
  end if;

  update public.members
     set last_login_at = now()
   where id = existing.id
   returning * into existing;

  perform private.record_attempt(v_student_id, 'password', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(existing));
end;
$$;

revoke all on function private.member_password_payload(text) from public, anon, authenticated;
revoke all on function public.auth_signup(text, text, text, text) from public;
revoke all on function public.auth_verify_member_password(text, text, text) from public;
grant execute on function public.auth_signup(text, text, text, text) to anon, authenticated;
grant execute on function public.auth_verify_member_password(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
