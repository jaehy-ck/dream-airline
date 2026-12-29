-- SKY RACER: star rings (300 points) speed the plane up for 2.5 seconds.
-- Apply after 20261230100000_sky_racer.sql.
-- Only public.sky_racer_finish is replaced, so distance and section use the extra speed.
-- Tables, saved records, permissions and the other functions stay as they are.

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
  dash_ms integer := coalesce(private.sky_racer_int(p_stats, 'dash_ms'), 0);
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
  course_ms := play_ms + boost_ms * 0.6 + dash_ms * 0.4;
  rings := basic + gold + star;
  boosted := boosted_basic + boosted_gold + boosted_star;

  valid := coalesce(
    -- The flight cannot be longer than the time that really passed.
    play_ms between 1 and 7200000
    and play_ms <= elapsed_ms + 1000
    -- Boosters are earned with 10 normal rings and last 5 seconds.
    and boost_ms <= play_ms
    and boost_ms <= boosters * 5000
    -- Each star ring gives at most 2.5 seconds of extra speed.
    and dash_ms <= play_ms
    and dash_ms <= star * 2500
    and boosters * 10 <= rings - boosted
    and boosted_basic <= basic and boosted_gold <= gold and boosted_star <= star
    -- The course never contains more rings than this.
    and rings <= course_ms / 300 + 2
    and gold <= course_ms / 900 + 2
    and star <= course_ms / 3000 + 2
    and boosted <= boost_ms * 2.0 / 300 + 2 * boosters,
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

notify pgrst, 'reload schema';
