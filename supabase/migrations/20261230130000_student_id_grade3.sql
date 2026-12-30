-- Allow grade 3 student IDs. Grade 1-3, class 01-12, number 01-35, plus test ID 00001.
-- Apply after 20261223180000_student_id_range.sql.
-- Existing IDs stay valid. This only widens the first digit from 1-2 to 1-3.

create or replace function private.normalize_student_id(p_student_id text)
returns text
language sql
immutable
as $$
  select case
    when btrim(p_student_id) ~ '^([123](0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[0-5])|00001)$'
    then btrim(p_student_id)
  end;
$$;
