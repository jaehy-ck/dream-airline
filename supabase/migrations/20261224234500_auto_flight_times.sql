-- Auto takeoff and arrival. Apply after 20261224233000_menu_kind_order_limit.sql.
-- Admin save uses boarding start and boarding end only.
-- Takeoff is 5 minutes after boarding start. Arrival is 3 minutes before boarding end.
-- Existing flight times are not rewritten.

alter table public.flights drop constraint if exists flights_time_check;

alter table public.flights
  add constraint flights_time_check check (
    boarding_starts_at < boarding_ends_at
    and departs_at < arrives_at
    and boarding_starts_at >= departs_at - interval '24 hours'
    and arrives_at <= boarding_starts_at + interval '24 hours'
  );

create or replace function private.flight_phase(p_flight public.flights, p_now timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_takeoff interval := interval '5 minutes';
  v_landing interval := interval '5 minutes';
  v_airborne interval;
  v_takeoff_ends timestamptz;
  v_landing_starts timestamptz;
  v_status text;
  v_next timestamptz;
begin
  if p_now < p_flight.boarding_starts_at then
    v_status := 'scheduled';
    v_next := p_flight.boarding_starts_at;
  elsif p_now >= p_flight.arrives_at then
    v_status := 'arrived';
    v_next := null;
  elsif p_now < p_flight.departs_at then
    v_status := 'boarding';
    v_next := p_flight.departs_at;
  else
    v_airborne := p_flight.arrives_at - p_flight.departs_at;
    if v_airborne <= v_takeoff + v_landing then
      v_takeoff_ends := p_flight.departs_at + (v_airborne / 2);
      v_landing_starts := v_takeoff_ends;
    else
      v_takeoff_ends := p_flight.departs_at + v_takeoff;
      v_landing_starts := p_flight.arrives_at - v_landing;
    end if;

    if p_now < v_takeoff_ends then
      v_status := 'takeoff';
      v_next := v_takeoff_ends;
    elsif p_now < v_landing_starts then
      v_status := 'in_flight';
      v_next := v_landing_starts;
    else
      v_status := 'landing';
      v_next := p_flight.arrives_at;
    end if;
  end if;

  return jsonb_build_object(
    'status', v_status,
    'next_change_at', v_next,
    'server_now', p_now
  );
end;
$$;

create or replace function public.flight_admin_save(p_secret text, p_token text, p_id text, p_flight jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  v_id uuid;
  old_row public.flights;
  saved public.flights;
  v_number text := upper(btrim(coalesce(p_flight->>'flight_number', '')));
  v_origin text := p_flight->>'origin';
  v_destination text := p_flight->>'destination';
  v_board timestamptz := private.parse_seoul_time(p_flight->>'boarding_starts');
  v_board_end timestamptz := private.parse_seoul_time(p_flight->>'boarding_ends');
  v_depart timestamptz;
  v_arrive timestamptz;
  v_layout jsonb;
  v_seats integer;
  v_constraint text;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  if coalesce(p_id, '') <> '' then
    if p_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'code', 'flight_not_found');
    end if;
    v_id := p_id::uuid;
    select * into old_row from public.flights where id = v_id for update;
    if old_row.id is null then
      return jsonb_build_object('ok', false, 'code', 'flight_not_found');
    end if;
  end if;

  if v_number !~ '^([A-Z][A-Z0-9]|[0-9][A-Z])[0-9]{1,4}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_flight_number');
  end if;
  if v_origin is distinct from 'ICN'
     or not exists (select 1 from public.airports where code = v_destination and role = 'destination') then
    return jsonb_build_object('ok', false, 'code', 'invalid_route');
  end if;
  if v_board is null or v_board_end is null or v_board >= v_board_end then
    return jsonb_build_object('ok', false, 'code', 'invalid_time');
  end if;

  v_depart := v_board + interval '5 minutes';
  v_arrive := v_board_end - interval '3 minutes';
  if v_arrive <= v_depart then
    return jsonb_build_object('ok', false, 'code', 'invalid_time_order');
  end if;
  if v_depart <= now() and v_depart is distinct from old_row.departs_at then
    return jsonb_build_object('ok', false, 'code', 'past_time');
  end if;

  v_layout := jsonb_build_object(
    'firstRow', p_flight->'seat_layout'->'firstRow',
    'rows', p_flight->'seat_layout'->'rows',
    'blocks', p_flight->'seat_layout'->'blocks',
    'missing', coalesce(p_flight->'seat_layout'->'missing', '[]')
  );
  select count(*) into v_seats from private.expand_seats(v_layout);
  if v_seats = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_layout');
  end if;
  if coalesce(p_flight->>'seat_count', '') <> v_seats::text then
    return jsonb_build_object('ok', false, 'code', 'seat_count_mismatch');
  end if;

  if v_id is not null and old_row.seat_layout <> v_layout
     and exists (select 1 from public.bookings where flight_id = v_id) then
    return jsonb_build_object('ok', false, 'code', 'flight_has_bookings');
  end if;

  if v_id is null then
    insert into public.flights (flight_number, origin, destination, boarding_starts_at, boarding_ends_at,
      departs_at, arrives_at, seat_layout, seat_count, booking_open, created_by)
    values (v_number, v_origin, v_destination, v_board, v_board_end, v_depart, v_arrive,
      v_layout, v_seats, coalesce(p_flight->>'booking_open', 'true') = 'true', me.id)
    returning * into saved;
  else
    update public.flights
       set flight_number = v_number, origin = v_origin, destination = v_destination,
           boarding_starts_at = v_board, boarding_ends_at = v_board_end,
           departs_at = v_depart, arrives_at = v_arrive,
           seat_layout = v_layout, seat_count = v_seats,
           booking_open = coalesce(p_flight->>'booking_open', 'true') = 'true',
           updated_at = now()
     where id = v_id
     returning * into saved;
  end if;

  if old_row.id is null or old_row.seat_layout <> v_layout then
    delete from public.flight_seats where flight_id = saved.id;
    insert into public.flight_seats (flight_id, label, row_number, column_letter, status)
    select saved.id, s.label, s.row_number, s.column_letter, 'available'
    from private.expand_seats(v_layout) s;
  end if;

  return jsonb_build_object('ok', true, 'code', 'ok', 'flight', private.flight_public(saved));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate_flight');
  when check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    return jsonb_build_object('ok', false, 'code',
      case when v_constraint = 'flights_time_check' then 'invalid_time_order' else 'invalid_flight' end);
  when foreign_key_violation then
    return jsonb_build_object('ok', false, 'code', 'flight_has_bookings');
end;
$$;

revoke all on function private.flight_phase(public.flights, timestamptz) from public, anon, authenticated;
revoke all on function public.flight_admin_save(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.flight_admin_save(text, text, text, jsonb) to anon;

notify pgrst, 'reload schema';
