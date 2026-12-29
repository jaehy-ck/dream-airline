-- Run in the Supabase SQL editor. This cannot be done from the website.
-- Running it again for the same student ID changes the name and password.
-- Do not save real passwords in this file.

select public.register_admin('학번', '이름', '비밀번호');
