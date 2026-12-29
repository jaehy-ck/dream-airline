-- Seat bookings. Apply after 20261223200000_flights.sql.
-- A confirmed booking and the seat status change happen in one function call.
-- Cancelled rows stay in the table. The seat becomes available again.
-- Confirmed bookings, not the seat flag alone, decide whether a seat is taken.

alter table public.flight_seats
  add column if not exists status text not null default 'available';

alter table public.flight_seats
  drop constraint if exists flight_seats_status_check;
alter table public.flight_seats
  add constraint flight_seats_status_check check (status in ('available', 'booked'));

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  flight_id uuid not null references public.flights (id),
  seat_label text not null,
  status text not null check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint bookings_seat_fk foreign key (flight_id, seat_label)
    references public.flight_seats (flight_id, label),
  constraint bookings_cancel_check check (
    (status = 'confirmed' and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null)
  )
);

-- One confirmed booking per seat. A member may hold more than one confirmed booking.
create unique index if not exists bookings_one_confirmed_seat
  on public.bookings (flight_id, seat_label)
  where status = 'confirmed';
create index if not exists bookings_member_idx on public.bookings (member_id, created_at desc);
create index if not exists bookings_flight_idx on public.bookings (flight_id, created_at desc);

alter table public.bookings enable row level security;
revoke all on table public.bookings from public, anon, authenticated;

create or replace function private.booking_public(p_booking public.bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select jsonb_build_object(
    'id', p_booking.id,
    'status', p_booking.status,
    'seat_label', p_booking.seat_label,
    'created_at', p_booking.created_at,
    'cancelled_at', p_booking.cancelled_at,
    'cancellable', p_booking.status = 'confirmed'
      and now() < f.boarding_starts_at
      and now() < f.arrives_at,
    'flight', private.flight_public(f)
  )
  from public.flights f
  where f.id = p_booking.flight_id;
$$;

create or replace function public.flight_seats_list(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.flights;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  select * into found from public.flights where id::text = p_id;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'flight', private.flight_public(found),
    'seats', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'label', s.label,
        'row_number', s.row_number,
        'column_letter', s.column_letter,
        -- A confirmed booking wins over a stale seat flag.
        'status', case
          when exists (
            select 1 from public.bookings b
            where b.flight_id = s.flight_id
              and b.seat_label = s.label
              and b.status = 'confirmed'
          ) then 'booked'
          else 'available'
        end
      ) order by s.row_number, s.column_letter), '[]')
      from public.flight_seats s
      where s.flight_id = found.id
    )
  );
end;
$$;

create or replace function public.booking_confirm(p_secret text, p_token text, p_flight_id text, p_seat text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.flights;
  seat public.flight_seats;
  saved public.bookings;
  v_seat text := upper(btrim(coalesce(p_seat, '')));
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_flight_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  if v_seat !~ '^[0-9]{2}[A-Z]$' then
    return jsonb_build_object('ok', false, 'code', 'seat_not_found');
  end if;

  -- Same lock order as cancel: flight, then seat.
  select * into found from public.flights where id = p_flight_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  if not found.booking_open or now() >= found.boarding_starts_at then
    return jsonb_build_object('ok', false, 'code', 'booking_closed');
  end if;

  select * into seat
  from public.flight_seats
  where flight_id = found.id and label = v_seat
  for update;
  if seat.label is null then
    return jsonb_build_object('ok', false, 'code', 'seat_not_found');
  end if;
  if exists (
    select 1 from public.bookings
    where flight_id = found.id and seat_label = seat.label and status = 'confirmed'
  ) then
    return jsonb_build_object('ok', false, 'code', 'seat_taken');
  end if;

  insert into public.bookings (member_id, flight_id, seat_label, status)
  values (me.id, found.id, seat.label, 'confirmed')
  returning * into saved;

  update public.flight_seats
     set status = 'booked'
   where flight_id = found.id and label = seat.label;

  return jsonb_build_object('ok', true, 'code', 'ok', 'booking', private.booking_public(saved));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'seat_taken');
end;
$$;

-- Home shows one boarding pass: the nearest confirmed booking that has not arrived yet.
create or replace function public.booking_mine(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.bookings;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  select b.* into found
  from public.bookings b
  join public.flights f on f.id = b.flight_id
  where b.member_id = me.id
    and b.status = 'confirmed'
    and f.arrives_at > now()
  order by f.departs_at, b.created_at
  limit 1;
  if found.id is null then
    return jsonb_build_object('ok', true, 'code', 'ok', 'booking', null);
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'booking', private.booking_public(found));
end;
$$;

-- The signed-in member's own upcoming confirmed bookings. Other members' rows are not returned.
create or replace function public.booking_mine_list(p_secret text, p_token text)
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'bookings', (
    select coalesce(jsonb_agg(private.booking_public(b) order by f.departs_at, b.created_at), '[]')
    from public.bookings b
    join public.flights f on f.id = b.flight_id
    where b.member_id = me.id
      and b.status = 'confirmed'
      and f.arrives_at > now()
  ));
end;
$$;

create or replace function public.booking_cancel(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.bookings;
  flight public.flights;
  seat public.flight_seats;
  v_flight_id uuid;
  v_seat text;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;

  -- Read the target first, then lock in the same order as booking_confirm.
  select b.flight_id, b.seat_label into v_flight_id, v_seat
  from public.bookings b
  where b.id = p_id::uuid and b.member_id = me.id;
  if v_flight_id is null then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;

  select * into flight from public.flights where id = v_flight_id for update;
  select * into seat
  from public.flight_seats
  where flight_id = v_flight_id and label = v_seat
  for update;
  select * into found from public.bookings where id = p_id::uuid for update;

  if found.id is null or found.member_id <> me.id or found.status <> 'confirmed' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;
  if flight.id is null or now() >= flight.boarding_starts_at or now() >= flight.arrives_at then
    return jsonb_build_object('ok', false, 'code', 'cancel_closed');
  end if;

  update public.bookings
     set status = 'cancelled', cancelled_at = now()
   where id = found.id
   returning * into found;

  update public.flight_seats
     set status = 'available'
   where flight_id = found.flight_id
     and label = found.seat_label
     and not exists (
       select 1 from public.bookings b
       where b.flight_id = found.flight_id
         and b.seat_label = found.seat_label
         and b.status = 'confirmed'
     );

  return jsonb_build_object('ok', true, 'code', 'ok', 'booking', private.booking_public(found));
end;
$$;

create or replace function public.booking_admin_list(p_secret text, p_token text)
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
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'bookings', (
    select coalesce(jsonb_agg(item order by created_at desc), '[]')
    from (
      select
        private.booking_public(b) || jsonb_build_object(
          'student_id', m.student_id,
          'member_name', m.name
        ) as item,
        b.created_at
      from public.bookings b
      join public.members m on m.id = b.member_id
      order by b.created_at desc
      limit 300
    ) listed
  ));
end;
$$;

-- Keep the existing save rules. A layout change is refused once any booking exists,
-- because cancelled rows still point at the original seats.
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
  v_depart timestamptz := private.parse_seoul_time(p_flight->>'departs');
  v_arrive timestamptz := private.parse_seoul_time(p_flight->>'arrives');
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
  if v_board is null or v_board_end is null or v_depart is null or v_arrive is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_time');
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

revoke all on function private.booking_public(public.bookings) from public, anon, authenticated;

revoke all on function public.flight_seats_list(text, text, text) from public, anon, authenticated;
revoke all on function public.booking_confirm(text, text, text, text) from public, anon, authenticated;
revoke all on function public.booking_mine(text, text) from public, anon, authenticated;
revoke all on function public.booking_mine_list(text, text) from public, anon, authenticated;
revoke all on function public.booking_cancel(text, text, text) from public, anon, authenticated;
revoke all on function public.booking_admin_list(text, text) from public, anon, authenticated;
revoke all on function public.flight_admin_save(text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.flight_seats_list(text, text, text) to anon;
grant execute on function public.booking_confirm(text, text, text, text) to anon;
grant execute on function public.booking_mine(text, text) to anon;
grant execute on function public.booking_mine_list(text, text) to anon;
grant execute on function public.booking_cancel(text, text, text) to anon;
grant execute on function public.booking_admin_list(text, text) to anon;
grant execute on function public.flight_admin_save(text, text, text, jsonb) to anon;

notify pgrst, 'reload schema';
