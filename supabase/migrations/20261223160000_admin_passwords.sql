-- Admins are designated from the SQL editor only and sign in with a password.
-- Apply after 20261223150000_members_auth.sql.

alter table public.members add column if not exists admin_password_hash text;
-- Pre-registered admins do not have a birth date on file.
alter table public.members alter column birth_date_hash drop not null;

create or replace function private.admin_password_payload(p_password text)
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
  return encode(extensions.hmac('admin:' || p_password, pepper, 'sha256'), 'hex');
end;
$$;

-- Dashboard only. Creates the admin, or updates the existing member with that student ID.
create or replace function public.register_admin(p_student_id text, p_name text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_student_id text := private.normalize_student_id(p_student_id);
  v_name text := private.normalize_name(p_name);
  v_hash text;
  saved public.members;
begin
  if v_student_id is null or v_student_id !~ '^[0-9]{1,20}$' then
    raise exception 'invalid student id';
  end if;
  if v_name is null or char_length(v_name) > 40 then
    raise exception 'invalid name';
  end if;
  if p_password is null or char_length(p_password) not between 4 and 72 then
    raise exception 'password must be 4 to 72 characters';
  end if;

  v_hash := extensions.crypt(private.admin_password_payload(p_password), extensions.gen_salt('bf', 10));

  insert into public.members as m (student_id, name, role, admin_password_hash)
  values (v_student_id, v_name, 'admin', v_hash)
  on conflict (student_id) do update
    set name = excluded.name,
        role = 'admin',
        admin_password_hash = excluded.admin_password_hash
  returning * into saved;

  return private.member_public(saved);
end;
$$;

create or replace function public.auth_verify_admin_password(p_student_id text, p_name text, p_password text)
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
  if private.is_rate_limited(v_student_id, 'admin') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  select * into existing from public.members where members.student_id = v_student_id;
  if existing.id is null
     or existing.role <> 'admin'
     or existing.admin_password_hash is null
     or lower(existing.name) <> lower(v_name)
     or extensions.crypt(private.admin_password_payload(p_password), existing.admin_password_hash)
        <> existing.admin_password_hash then
    perform private.record_attempt(v_student_id, 'admin', false);
    return jsonb_build_object('ok', false, 'code', 'password_mismatch');
  end if;

  update public.members
     set last_login_at = now()
   where id = existing.id
   returning * into existing;

  perform private.record_attempt(v_student_id, 'admin', true);
  return jsonb_build_object('ok', true, 'code', 'logged_in', 'member', private.member_public(existing));
end;
$$;

-- Replaced by the functions above.
drop function if exists public.auth_verify_admin(text, text, text);
drop function if exists public.promote_member_to_admin(text);

-- Supabase grants new public functions to anon/authenticated by default, so revoke them by name.
revoke all on function private.admin_password_payload(text) from public, anon, authenticated;
revoke all on function public.register_admin(text, text, text) from public, anon, authenticated;
revoke all on function public.auth_verify_admin_password(text, text, text) from public;
grant execute on function public.auth_verify_admin_password(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
