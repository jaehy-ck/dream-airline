-- SKY RACER mini game. Apply after 20261229124000_ordered_flight_times.sql.
-- Adds two tables and three functions. No existing table or function is changed.
--
-- The browser never sends a score to be stored as is. It sends what happened in the flight
-- (time, rings, boosters) and this file calculates the score again. A run is issued by the
-- server, belongs to one member, is timed by the database clock and can be used once.
-- The numbers here must match src/features/sky-racer/rules.ts.

create table if not exists public.sky_racer_runs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished', 'rejected', 'replaced')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb
);

create index if not exists sky_racer_runs_member_idx
  on public.sky_racer_runs (member_id, started_at desc);

create table if not exists public.sky_racer_scores (
  member_id uuid primary key references public.members (id) on delete cascade,
  best_score integer not null check (best_score >= 0),
  best_at timestamptz not null default now(),
  best_section integer not null check (best_section >= 1),
  best_rings integer not null check (best_rings >= 0),
  best_play_ms integer not null check (best_play_ms >= 0),
  plays integer not null default 1 check (plays >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sky_racer_scores_rank_idx
  on public.sky_racer_scores (best_score desc, best_at);

alter table public.sky_racer_runs enable row level security;
alter table public.sky_racer_scores enable row level security;
revoke all on table public.sky_racer_runs from public, anon, authenticated;
revoke all on table public.sky_racer_scores from public, anon, authenticated;

-- Whole number between 0 and 99999999, otherwise null.
create or replace function private.sky_racer_int(p_stats jsonb, p_key text)
returns integer
language sql
immutable
as $$
  select case
    when jsonb_typeof(p_stats -> p_key) = 'number' and (p_stats ->> p_key) ~ '^[0-9]{1,8}$'
      then (p_stats ->> p_key)::integer
  end;
$$;

-- The ranking shows a masked name. Student ids are never returned.
create or replace function private.sky_racer_display_name(p_name text)
returns text
language sql
immutable
as $$
  select case
    when char_length(btrim(p_name)) <= 1 then btrim(p_name) || '*'
    when char_length(btrim(p_name)) = 2 then left(btrim(p_name), 1) || '*'
    else left(btrim(p_name), 1) || repeat('*', char_length(btrim(p_name)) - 2) || right(btrim(p_name), 1)
  end;
$$;

-- Tells open ranking screens to load the ranking again. The message carries no data.
create or replace function private.sky_racer_notify()
returns trigger
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.best_score = old.best_score then
    return null;
  end if;
  begin
    perform realtime.send('{}'::jsonb, 'ranking_changed', 'sky-racer-ranking', false);
  exception when others then
    -- A realtime problem must never block saving a score.
    raise warning 'sky racer realtime: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists sky_racer_scores_notify on public.sky_racer_scores;
create trigger sky_racer_scores_notify
  after insert or update on public.sky_racer_scores
  for each row execute function private.sky_racer_notify();

create or replace function public.sky_racer_start(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  run_id uuid;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  delete from public.sky_racer_runs
  where member_id = me.id and started_at < now() - interval '1 day';
  -- One flight at a time per member.
  update public.sky_racer_runs set status = 'replaced', finished_at = now()
  where member_id = me.id and status = 'active';
  insert into public.sky_racer_runs (member_id) values (me.id) returning id into run_id;
  return jsonb_build_object('ok', true, 'code', 'ok', 'run_id', run_id);
end;
$$;

create or replace function public.sky_racer_finish(p_secret text, p_token text, p_run_id text, p_stats jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  run public.sky_racer_runs;
  play_ms integer := private.sky_racer_int(p_stats, 'play_ms');
  boost_ms integer := private.sky_racer_int(p_stats, 'boost_ms');
  boosters integer := private.sky_racer_int(p_stats, 'boosters');
  basic integer := private.sky_racer_int(p_stats, 'basic');
  gold integer := private.sky_racer_int(p_stats, 'gold');
  star integer := private.sky_racer_int(p_stats, 'star');
  boosted_basic integer := private.sky_racer_int(p_stats, 'boosted_basic');
  boosted_gold integer := private.sky_racer_int(p_stats, 'boosted_gold');
  boosted_star integer := private.sky_racer_int(p_stats, 'boosted_star');
  sent_score integer := private.sky_racer_int(p_stats, 'score');
  elapsed_ms numeric;
  course_ms numeric;
  rings integer;
  boosted integer;
  section integer;
  score integer;
  valid boolean;
  previous integer;
  best integer;
  achieved timestamptz;
  rank integer;
  answer jsonb;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_run_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'run_not_found');
  end if;

  select * into run from public.sky_racer_runs
  where id = p_run_id::uuid and member_id = me.id
  for update;
  if run.id is null then
    return jsonb_build_object('ok', false, 'code', 'run_not_found');
  end if;
  -- A retry after a lost response gets the first answer. The new numbers are ignored.
  if run.status = 'finished' then
    return run.result;
  end if;
  if run.status = 'rejected' then
    return jsonb_build_object('ok', false, 'code', 'score_rejected');
  end if;
  if run.status <> 'active' or run.started_at < now() - interval '3 hours' then
    return jsonb_build_object('ok', false, 'code', 'run_expired');
  end if;

  elapsed_ms := extract(epoch from (now() - run.started_at)) * 1000;
  course_ms := play_ms + boost_ms * 0.6;
  rings := basic + gold + star;
  boosted := boosted_basic + boosted_gold + boosted_star;

  valid := coalesce(
    -- The flight cannot be longer than the time that really passed.
    play_ms between 1 and 7200000
    and play_ms <= elapsed_ms + 1000
    -- Boosters are earned with 10 normal rings and last 5 seconds.
    and boost_ms <= play_ms
    and boost_ms <= boosters * 5000
    and boosters * 10 <= rings - boosted
    and boosted_basic <= basic and boosted_gold <= gold and boosted_star <= star
    -- The course never contains more rings than this.
    and rings <= course_ms / 300 + 2
    and gold <= course_ms / 900 + 2
    and star <= course_ms / 3000 + 2
    and boosted <= boost_ms * 1.6 / 300 + 2 * boosters,
    false);

  if valid then
    section := case
      when course_ms >= 110000 then 5 + floor((course_ms - 110000) / 40000)::integer
      when course_ms >= 75000 then 4
      when course_ms >= 45000 then 3
      when course_ms >= 20000 then 2
      else 1
    end;
    score := floor(course_ms / 100)::integer
      + 100 * (basic + boosted_basic)
      + 200 * (gold + boosted_gold)
      + 300 * (star + boosted_star)
      + 500 * (section - 1);
    valid := coalesce(sent_score = score, false);
  end if;

  if not valid then
    update public.sky_racer_runs set status = 'rejected', finished_at = now() where id = run.id;
    return jsonb_build_object('ok', false, 'code', 'score_rejected');
  end if;

  select s.best_score into previous from public.sky_racer_scores s where s.member_id = me.id for update;

  insert into public.sky_racer_scores as s
    (member_id, best_score, best_section, best_rings, best_play_ms)
  values (me.id, score, section, rings, play_ms)
  on conflict (member_id) do update set
    plays = s.plays + 1,
    updated_at = now(),
    best_score = greatest(s.best_score, excluded.best_score),
    best_at = case when excluded.best_score > s.best_score then now() else s.best_at end,
    best_section = case when excluded.best_score > s.best_score then excluded.best_section else s.best_section end,
    best_rings = case when excluded.best_score > s.best_score then excluded.best_rings else s.best_rings end,
    best_play_ms = case when excluded.best_score > s.best_score then excluded.best_play_ms else s.best_play_ms end
  returning s.best_score, s.best_at into best, achieved;

  select count(*) + 1 into rank from public.sky_racer_scores s
  where s.best_score > best or (s.best_score = best and s.best_at < achieved);

  answer := jsonb_build_object(
    'ok', true, 'code', 'ok',
    'score', score,
    'best_score', best,
    'previous_best', previous,
    'is_record', previous is null or score > previous,
    'rank', rank
  );
  update public.sky_racer_runs set status = 'finished', finished_at = now(), result = answer where id = run.id;
  return answer;
end;
$$;

create or replace function public.sky_racer_ranking(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  return (
    with ranked as (
      select s.*, row_number() over (order by s.best_score desc, s.best_at, s.member_id) as place
      from public.sky_racer_scores s
    ), shown as (
      select r.place, r.member_id = me.id as is_me, jsonb_build_object(
        'rank', r.place,
        'name', private.sky_racer_display_name(m.name),
        'score', r.best_score,
        'section', r.best_section,
        'achieved_at', r.best_at,
        'is_me', r.member_id = me.id
      ) as entry
      from ranked r
      join public.members m on m.id = r.member_id
      where r.place <= 50 or r.member_id = me.id
    )
    select jsonb_build_object(
      'ok', true, 'code', 'ok',
      'entries', coalesce(jsonb_agg(entry order by place) filter (where place <= 50), '[]'::jsonb),
      'me', (select entry from shown where is_me)
    )
    from shown
  );
end;
$$;

revoke all on function private.sky_racer_int(jsonb, text) from public, anon, authenticated;
revoke all on function private.sky_racer_display_name(text) from public, anon, authenticated;
revoke all on function private.sky_racer_notify() from public, anon, authenticated;
revoke all on function public.sky_racer_start(text, text) from public, anon, authenticated;
revoke all on function public.sky_racer_finish(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.sky_racer_ranking(text, text) from public, anon, authenticated;
grant execute on function public.sky_racer_start(text, text) to anon;
grant execute on function public.sky_racer_finish(text, text, text, jsonb) to anon;
grant execute on function public.sky_racer_ranking(text, text) to anon;

notify pgrst, 'reload schema';
