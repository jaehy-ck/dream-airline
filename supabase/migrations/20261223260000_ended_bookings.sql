-- Ended booking and flight history. Apply after 20261223250000_flight_mode.sql.
-- Read-only queries. Existing booking, order, crew, and flight-mode functions are not replaced.
-- End time is decided only by database now().
-- Arrived: confirmed booking and flights.arrives_at <= now().
-- Cancelled: booking status is cancelled, even if the flight has not arrived yet.

create or replace function private.booking_end_reason(
  p_booking public.bookings,
  p_flight public.flights,
  p_now timestamptz
)
returns text
language sql
stable
as $$
  select case
    when p_booking.status = 'cancelled' then 'cancelled'
    when p_booking.status = 'confirmed' and p_flight.arrives_at <= p_now then 'arrived'
    else null
  end;
$$;

-- Orders stay attached only when booking, member, flight, and seat all match.
create or replace function private.booking_orders_json(p_booking public.bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select coalesce(jsonb_agg(private.cabin_order_public(o) order by o.created_at, o.id), '[]')
  from public.cabin_orders o
  where o.booking_id = p_booking.id
    and o.member_id = p_booking.member_id
    and o.flight_id = p_booking.flight_id
    and o.seat_label = p_booking.seat_label;
$$;

create or replace function private.booking_crew_json(p_booking public.bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select coalesce(jsonb_agg(private.crew_request_public(r) order by r.created_at, r.id), '[]')
  from public.crew_requests r
  where r.booking_id = p_booking.id
    and r.member_id = p_booking.member_id
    and r.flight_id = p_booking.flight_id
    and r.seat_label = p_booking.seat_label;
$$;

-- The signed-in member's own ended bookings. Other members' rows are not returned.
create or replace function public.booking_ended_mine(p_secret text, p_token text)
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

  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'server_now', v_now,
    'bookings', (
      select coalesce(jsonb_agg(item order by arrives_at desc, created_at desc), '[]')
      from (
        select
          private.booking_public(b) || jsonb_build_object(
            'end_reason', private.booking_end_reason(b, f, v_now),
            'orders', private.booking_orders_json(b),
            'crew_requests', private.booking_crew_json(b)
          ) as item,
          f.arrives_at,
          b.created_at
        from public.bookings b
        join public.flights f on f.id = b.flight_id
        where b.member_id = me.id
          and private.booking_end_reason(b, f, v_now) is not null
      ) listed
    )
  );
end;
$$;

-- Ended flights for admins. A flight is ended only when arrives_at <= now().
create or replace function public.flight_admin_ended_list(p_secret text, p_token text)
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
      select coalesce(jsonb_agg(item order by arrives_at desc, flight_number), '[]')
      from (
        select
          private.flight_public(f) || jsonb_build_object(
            'status', 'arrived',
            'booking_count', (
              select count(*) from public.bookings b where b.flight_id = f.id
            ),
            'arrived_count', (
              select count(*) from public.bookings b
              where b.flight_id = f.id and b.status = 'confirmed'
            ),
            'cancelled_count', (
              select count(*) from public.bookings b
              where b.flight_id = f.id and b.status = 'cancelled'
            ),
            'order_count', (
              select count(*)
              from public.bookings b
              join public.cabin_orders o
                on o.booking_id = b.id
               and o.member_id = b.member_id
               and o.flight_id = b.flight_id
               and o.seat_label = b.seat_label
              where b.flight_id = f.id
            ),
            'crew_request_count', (
              select count(*)
              from public.bookings b
              join public.crew_requests r
                on r.booking_id = b.id
               and r.member_id = b.member_id
               and r.flight_id = b.flight_id
               and r.seat_label = b.seat_label
              where b.flight_id = f.id
            )
          ) as item,
          f.arrives_at,
          f.flight_number
        from public.flights f
        where f.arrives_at <= v_now
      ) listed
    )
  );
end;
$$;

-- One ended flight, with every booking and the orders and crew calls tied to that booking.
create or replace function public.flight_admin_ended_detail(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.flights;
  v_now timestamptz := now();
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;

  select * into found from public.flights where id = p_id::uuid;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  if found.arrives_at > v_now then
    return jsonb_build_object('ok', false, 'code', 'flight_not_ended');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'server_now', v_now,
    'flight', private.flight_public(found) || jsonb_build_object('status', 'arrived'),
    'bookings', (
      select coalesce(jsonb_agg(item order by seat_label, created_at), '[]')
      from (
        select
          private.booking_public(b) || jsonb_build_object(
            'student_id', m.student_id,
            'member_name', m.name,
            'end_reason', private.booking_end_reason(b, found, v_now),
            'orders', private.booking_orders_json(b),
            'crew_requests', private.booking_crew_json(b)
          ) as item,
          b.seat_label,
          b.created_at
        from public.bookings b
        join public.members m on m.id = b.member_id
        where b.flight_id = found.id
      ) listed
    )
  );
end;
$$;

revoke all on function private.booking_end_reason(public.bookings, public.flights, timestamptz) from public, anon, authenticated;
revoke all on function private.booking_orders_json(public.bookings) from public, anon, authenticated;
revoke all on function private.booking_crew_json(public.bookings) from public, anon, authenticated;

revoke all on function public.booking_ended_mine(text, text) from public, anon, authenticated;
revoke all on function public.flight_admin_ended_list(text, text) from public, anon, authenticated;
revoke all on function public.flight_admin_ended_detail(text, text, text) from public, anon, authenticated;

grant execute on function public.booking_ended_mine(text, text) to anon;
grant execute on function public.flight_admin_ended_list(text, text) to anon;
grant execute on function public.flight_admin_ended_detail(text, text, text) to anon;

notify pgrst, 'reload schema';
