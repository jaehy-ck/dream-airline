-- Limit student IDs to real ones: grade 1-2, class 01-12, number 01-35, plus test ID 00001.
-- Apply after 20261223170000_member_passwords.sql.
-- Sign-up, sign-in and admin registration all read the ID through this function
-- and reject null, so out-of-range IDs are refused everywhere.

create or replace function private.normalize_student_id(p_student_id text)
returns text
language sql
immutable
as $$
  select case
    when btrim(p_student_id) ~ '^([12](0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[0-5])|00001)$'
    then btrim(p_student_id)
  end;
$$;

-- Lists existing members outside the range. They can no longer sign in.
select student_id, name, role
from public.members
where private.normalize_student_id(student_id) is null
order by student_id;
