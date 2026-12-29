-- Virtual club places, flights and per-flight seats.
-- Seoul (ICN) is the only departure airport. Tokyo, Paris and Helsinki are destinations only.
-- Apply after 20261223190000_sessions.sql.
-- Times are stored as timestamptz. Input is Asia/Seoul wall time and is converted here only.

create table if not exists public.airports (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  city text not null,
  country text not null,
  -- origin: departure only. destination: arrival only.
  role text not null check (role in ('origin', 'destination'))
);

insert into public.airports (code, city, country, role) values
  ('ICN', 'Seoul', 'KOREA', 'origin'),
  ('NRT', 'Tokyo', 'JAPAN', 'destination'),
  ('CDG', 'Paris', 'FRANCE', 'destination'),
  ('HEL', 'Helsinki', 'FINLAND', 'destination')
on conflict (code) do nothing;

create table if not exists public.flights (
  id uuid primary key default gen_random_uuid(),
  flight_number text not null check (flight_number ~ '^([A-Z][A-Z0-9]|[0-9][A-Z])[0-9]{1,4}$'),
  origin text not null references public.airports (code),
  destination text not null references public.airports (code),
  boarding_starts_at timestamptz not null,
  boarding_ends_at timestamptz not null,
  departs_at timestamptz not null,
  arrives_at timestamptz not null,
  departure_date date generated always as ((departs_at at time zone 'Asia/Seoul')::date) stored,
  -- {"firstRow": 8, "rows": 7, "blocks": ["AB", "CD"], "missing": ["08A"]}
  -- Blocks are separated by an aisle. "missing" lists positions without a seat.
  seat_layout jsonb not null,
  seat_count integer not null check (seat_count > 0),
  booking_open boolean not null default true,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint flights_route_check check (origin = 'ICN' and destination <> 'ICN'),
  constraint flights_time_check check (
    boarding_starts_at < boarding_ends_at
    and boarding_ends_at <= departs_at
    and departs_at < arrives_at
    and boarding_starts_at >= departs_at - interval '24 hours'
    and arrives_at <= departs_at + interval '24 hours'
  ),
  constraint flights_number_date_key unique (flight_number, departure_date)
);

create index if not exists flights_search_idx
  on public.flights (origin, destination, departure_date, departs_at);
create index if not exists flights_departs_idx on public.flights (departs_at);

-- One row per real seat. Bookings will reference (flight_id, label).
create table if not exists public.flight_seats (
  flight_id uuid not null references public.flights (id) on delete cascade,
  label text not null,
  row_number integer not null,
  column_letter text not null,
  primary key (flight_id, label)
);

alter table public.airports enable row level security;
alter table public.flights enable row level security;
alter table public.flight_seats enable row level security;
revoke all on table public.airports, public.flights, public.flight_seats from public, anon, authenticated;

-- The signed-in member, read from the database on every call. Null when not signed in.
create or replace function private.session_member(p_secret text, p_token text)
returns public.members
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  found_member public.members;
begin
  if not private.session_server_ok(p_secret) or p_token is null then
    return null;
  end if;
  select m.* into found_member
  from private.sessions s
  join public.members m on m.id = s.member_id
  where s.token_hash = private.hash_session_token(p_token)
    and s.revoked_at is null
    and s.expires_at > now();
  return found_member;
end;
$$;

-- 'YYYY-MM-DDTHH:MM' in Korean time. Null when it is not a real date and time.
create or replace function private.parse_seoul_time(p_value text)
returns timestamptz
language plpgsql
stable
as $$
begin
  if p_value is null or p_value !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return null;
  end if;
  return replace(p_value, 'T', ' ')::timestamp at time zone 'Asia/Seoul';
exception
  when others then
    return null;
end;
$$;

-- Expands a layout into seats. Returns no rows when the layout is invalid.
create or replace function private.expand_seats(p_layout jsonb)
returns table (label text, row_number integer, column_letter text)
language plpgsql
immutable
as $$
declare
  v_first integer;
  v_rows integer;
  v_letters text;
  v_missing text[];
begin
  if jsonb_typeof(p_layout) is distinct from 'object'
     or jsonb_typeof(p_layout->'blocks') is distinct from 'array'
     or jsonb_typeof(coalesce(p_layout->'missing', '[]')) <> 'array'
     or coalesce(p_layout->>'firstRow', '') !~ '^[0-9]{1,2}$'
     or coalesce(p_layout->>'rows', '') !~ '^[0-9]{1,2}$' then
    return;
  end if;
  v_first := (p_layout->>'firstRow')::integer;
  v_rows := (p_layout->>'rows')::integer;
  if v_first < 1 or v_rows < 1 or v_first + v_rows - 1 > 99 then
    return;
  end if;
  if jsonb_array_length(p_layout->'blocks') not between 1 and 4
     or exists (select 1 from jsonb_array_elements_text(p_layout->'blocks') b where b is null or b !~ '^[A-Z]{1,4}$') then
    return;
  end if;
  select string_agg(b, '') into v_letters from jsonb_array_elements_text(p_layout->'blocks') b;
  if (select count(distinct c) from regexp_split_to_table(v_letters, '') c) <> length(v_letters) then
    return;
  end if;
  select coalesce(array_agg(m), '{}') into v_missing
  from jsonb_array_elements_text(coalesce(p_layout->'missing', '[]')) m;
  -- Every missing position must exist in the grid.
  if exists (
    select 1 from unnest(v_missing) m
    where m is null or m not in (
      select lpad(r::text, 2, '0') || c
      from generate_series(v_first, v_first + v_rows - 1) r, regexp_split_to_table(v_letters, '') c
    )
  ) then
    return;
  end if;

  return query
  select lpad(r::text, 2, '0') || c, r, c
  from generate_series(v_first, v_first + v_rows - 1) r, regexp_split_to_table(v_letters, '') c
  where lpad(r::text, 2, '0') || c <> all (v_missing);
end;
$$;

create or replace function private.flight_public(p_flight public.flights)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_flight.id,
    'flight_number', p_flight.flight_number,
    'origin', (select to_jsonb(a) from public.airports a where a.code = p_flight.origin),
    'destination', (select to_jsonb(a) from public.airports a where a.code = p_flight.destination),
    'departure_date', p_flight.departure_date,
    'boarding_starts_at', p_flight.boarding_starts_at,
    'boarding_ends_at', p_flight.boarding_ends_at,
    'departs_at', p_flight.departs_at,
    'arrives_at', p_flight.arrives_at,
    'seat_layout', p_flight.seat_layout,
    'seat_count', p_flight.seat_count,
    'booking_open', p_flight.booking_open,
    -- Booking also closes by itself when boarding starts.
    'bookable', p_flight.booking_open and now() < p_flight.boarding_starts_at
  );
$$;

create or replace function public.flight_airports(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'airports',
    (select coalesce(jsonb_agg(to_jsonb(a) order by a.country, a.city), '[]') from public.airports a));
end;
$$;

-- Empty filters are ignored. Bands: morning < 12:00 <= afternoon < 18:00 <= evening (Korean time).
create or replace function public.flight_search(
  p_secret text, p_token text, p_origin text, p_destination text, p_date text, p_band text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  v_day timestamptz;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_origin, '') not in ('', 'ICN') then
    return jsonb_build_object('ok', false, 'code', 'invalid_route');
  end if;
  if coalesce(p_destination, '') <> ''
     and not exists (select 1 from public.airports where code = p_destination and role = 'destination') then
    return jsonb_build_object('ok', false, 'code', 'invalid_route');
  end if;
  if coalesce(p_date, '') <> '' then
    v_day := private.parse_seoul_time(p_date || 'T00:00');
    if v_day is null then
      return jsonb_build_object('ok', false, 'code', 'invalid_time');
    end if;
  end if;
  if coalesce(p_band, '') not in ('', 'morning', 'afternoon', 'evening') then
    return jsonb_build_object('ok', false, 'code', 'invalid_time');
  end if;

  return jsonb_build_object('ok', true, 'code', 'ok', 'flights', (
    select coalesce(jsonb_agg(private.flight_public(f) order by f.departs_at, f.flight_number), '[]')
    from (
      select fl.*
      from public.flights fl
      where fl.departs_at > now()
        and (coalesce(p_origin, '') = '' or fl.origin = p_origin)
        and (coalesce(p_destination, '') = '' or fl.destination = p_destination)
        and (v_day is null or fl.departure_date = (v_day at time zone 'Asia/Seoul')::date)
        and (coalesce(p_band, '') = '' or p_band = case
          when extract(hour from fl.departs_at at time zone 'Asia/Seoul') < 12 then 'morning'
          when extract(hour from fl.departs_at at time zone 'Asia/Seoul') < 18 then 'afternoon'
          else 'evening' end)
      order by fl.departs_at
      limit 100
    ) f
  ));
end;
$$;

create or replace function public.flight_get(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'flight', private.flight_public(found));
end;
$$;

create or replace function public.flight_admin_list(p_secret text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'flights', (
    select coalesce(jsonb_agg(private.flight_public(f) order by f.departs_at desc), '[]')
    from (select fl.* from public.flights fl order by fl.departs_at desc limit 300) f
  ));
end;
$$;

-- Creates a flight when p_id is empty, otherwise updates it.
create or replace function public.flight_admin_save(p_secret text, p_token text, p_id text, p_flight jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private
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
  -- Departure is always Seoul. Arrival must be one of the club destinations.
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

  -- Keep only known keys so equal layouts compare equal.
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

  -- Rebuild seats only when the layout changed.
  if old_row.id is null or old_row.seat_layout <> v_layout then
    delete from public.flight_seats where flight_id = saved.id;
    insert into public.flight_seats (flight_id, label, row_number, column_letter)
    select saved.id, s.label, s.row_number, s.column_letter from private.expand_seats(v_layout) s;
  end if;

  return jsonb_build_object('ok', true, 'code', 'ok', 'flight', private.flight_public(saved));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'duplicate_flight');
  when check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    return jsonb_build_object('ok', false, 'code',
      case when v_constraint = 'flights_time_check' then 'invalid_time_order' else 'invalid_flight' end);
end;
$$;

create or replace function public.flight_admin_set_open(p_secret text, p_token text, p_id text, p_open boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  saved public.flights;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  update public.flights set booking_open = coalesce(p_open, false), updated_at = now()
   where id::text = p_id
   returning * into saved;
  if saved.id is null then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'flight', private.flight_public(saved));
end;
$$;

create or replace function public.flight_admin_delete(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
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
  delete from public.flights where id::text = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok');
exception
  -- Bookings (next phase) will reference seats without cascading.
  when foreign_key_violation then
    return jsonb_build_object('ok', false, 'code', 'flight_has_bookings');
end;
$$;

revoke all on function private.session_member(text, text) from public, anon, authenticated;
revoke all on function private.parse_seoul_time(text) from public, anon, authenticated;
revoke all on function private.expand_seats(jsonb) from public, anon, authenticated;
revoke all on function private.flight_public(public.flights) from public, anon, authenticated;

-- Callable through the API, but useless without the server secret and a valid session.
grant execute on function public.flight_airports(text, text) to anon;
grant execute on function public.flight_search(text, text, text, text, text, text) to anon;
grant execute on function public.flight_get(text, text, text) to anon;
grant execute on function public.flight_admin_list(text, text) to anon;
grant execute on function public.flight_admin_save(text, text, text, jsonb) to anon;
grant execute on function public.flight_admin_set_open(text, text, text, boolean) to anon;
grant execute on function public.flight_admin_delete(text, text, text) to anon;

notify pgrst, 'reload schema';
