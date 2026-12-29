-- Flight mode status. Apply after 20261223240000_crew_requests.sql.
-- Status is calculated from flight times and database now().
-- Booking, order, and crew-call windows are not changed here.
-- Takeoff and landing lengths live only in private.flight_phase.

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
  elsif p_now < p_flight.boarding_ends_at then
    v_status := 'boarding';
    v_next := p_flight.boarding_ends_at;
  elsif p_now < p_flight.departs_at then
    -- Boarding has closed, but takeoff has not started. Keep the operating screen.
    v_status := 'boarding';
    v_next := p_flight.departs_at;
  elsif p_now >= p_flight.arrives_at then
    v_status := 'arrived';
    v_next := null;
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

-- One booking for the passenger flight screen.
-- Operating flight first, then the latest arrived flight, then the next scheduled flight.
create or replace function public.flight_mode_mine(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.bookings;
  flight public.flights;
  phase jsonb;
  v_now timestamptz := now();
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;

  select b.* into found
  from public.bookings b
  join public.flights f on f.id = b.flight_id
  where b.member_id = me.id
    and b.status = 'confirmed'
    and f.boarding_starts_at <= v_now
    and v_now < f.arrives_at
  order by f.departs_at, b.created_at
  limit 1;

  if found.id is null then
    select b.* into found
    from public.bookings b
    join public.flights f on f.id = b.flight_id
    where b.member_id = me.id
      and b.status = 'confirmed'
      and f.arrives_at <= v_now
    order by f.arrives_at desc, b.created_at desc
    limit 1;
  end if;

  if found.id is null then
    select b.* into found
    from public.bookings b
    join public.flights f on f.id = b.flight_id
    where b.member_id = me.id
      and b.status = 'confirmed'
      and v_now < f.boarding_starts_at
    order by f.departs_at, b.created_at
    limit 1;
  end if;

  if found.id is null then
    return jsonb_build_object('ok', true, 'code', 'ok', 'server_now', v_now, 'flight_mode', null);
  end if;

  select * into flight from public.flights where id = found.flight_id;
  phase := private.flight_phase(flight, v_now);

  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'server_now', v_now,
    'flight_mode', jsonb_build_object(
      'status', phase->>'status',
      'next_change_at', phase->'next_change_at',
      'booking', private.booking_public(found)
    )
  );
end;
$$;

create or replace function public.flight_mode_admin_list(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  v_now timestamptz := now();
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'server_now', v_now,
    'flights', (
      select coalesce(jsonb_agg(
        private.flight_public(f) || private.flight_phase(f, v_now)
        order by f.departs_at desc
      ), '[]')
      from (select fl.* from public.flights fl order by fl.departs_at desc limit 300) f
    )
  );
end;
$$;

revoke all on function private.flight_phase(public.flights, timestamptz) from public, anon, authenticated;
revoke all on function public.flight_mode_mine(text, text) from public, anon, authenticated;
revoke all on function public.flight_mode_admin_list(text, text) from public, anon, authenticated;

grant execute on function public.flight_mode_mine(text, text) to anon;
grant execute on function public.flight_mode_admin_list(text, text) to anon;

notify pgrst, 'reload schema';
