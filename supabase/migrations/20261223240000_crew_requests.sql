-- Crew service requests. Apply after 20261223230000_cabin_orders.sql.
-- A booking may have only one received or in_progress request.
-- Completed and cancelled rows stay in the table.
-- Flight id and seat come from the locked booking, not from the client.

create table if not exists public.crew_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  booking_id uuid not null references public.bookings (id),
  flight_id uuid not null references public.flights (id),
  seat_label text not null check (char_length(seat_label) between 1 and 8),
  kind text not null check (kind in ('water', 'blanket', 'extra', 'other')),
  detail text not null default '' check (char_length(detail) <= 200),
  status text not null check (status in ('received', 'in_progress', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz,
  constraint crew_requests_detail_kind_check check (
    (kind = 'other') or (detail = '')
  ),
  constraint crew_requests_status_time_check check (
    (status in ('received', 'in_progress') and completed_at is null and cancelled_at is null)
    or (status = 'completed' and completed_at is not null and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null and completed_at is null)
  )
);

create unique index if not exists crew_requests_one_open_booking
  on public.crew_requests (booking_id)
  where status in ('received', 'in_progress');
create index if not exists crew_requests_member_idx
  on public.crew_requests (member_id, created_at desc);
create index if not exists crew_requests_booking_idx
  on public.crew_requests (booking_id, created_at desc);
create index if not exists crew_requests_status_idx
  on public.crew_requests (status, created_at desc);

alter table public.crew_requests enable row level security;
revoke all on table public.crew_requests from public, anon, authenticated;

create or replace function private.crew_request_public(p_request public.crew_requests)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select jsonb_build_object(
    'id', p_request.id,
    'booking_id', p_request.booking_id,
    'flight_id', p_request.flight_id,
    'seat_label', p_request.seat_label,
    'kind', p_request.kind,
    'detail', p_request.detail,
    'status', p_request.status,
    'created_at', p_request.created_at,
    'updated_at', p_request.updated_at,
    'completed_at', p_request.completed_at,
    'cancelled_at', p_request.cancelled_at,
    'flight_number', f.flight_number
  )
  from public.flights f
  where f.id = p_request.flight_id;
$$;

create or replace function public.crew_request_bookings(p_secret text, p_token text)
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
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id,
      'seat_label', b.seat_label,
      'flight_number', f.flight_number,
      'origin', f.origin,
      'destination', f.destination,
      'boarding_starts_at', f.boarding_starts_at,
      'arrives_at', f.arrives_at
    ) order by f.departs_at, b.created_at), '[]')
    from public.bookings b
    join public.flights f on f.id = b.flight_id
    where b.member_id = me.id
      and b.status = 'confirmed'
      and f.boarding_starts_at <= now()
      and now() < f.arrives_at
  ));
end;
$$;

create or replace function public.crew_request_create(
  p_secret text, p_token text, p_booking_id text, p_kind text, p_detail text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  booking public.bookings;
  flight public.flights;
  saved public.crew_requests;
  v_detail text := btrim(coalesce(p_detail, ''));
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_booking_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;
  if p_kind is null or p_kind not in ('water', 'blanket', 'extra', 'other') then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;
  if char_length(v_detail) > 200 or (p_kind <> 'other' and v_detail <> '') then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;

  select * into booking
  from public.bookings
  where id = p_booking_id::uuid and member_id = me.id
  for update;
  if booking.id is null or booking.status <> 'confirmed' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;

  select * into flight from public.flights where id = booking.flight_id;
  if flight.id is null or flight.boarding_starts_at > now() or now() >= flight.arrives_at then
    return jsonb_build_object('ok', false, 'code', 'request_closed');
  end if;

  if exists (
    select 1 from public.crew_requests
    where booking_id = booking.id and status in ('received', 'in_progress')
  ) then
    return jsonb_build_object('ok', false, 'code', 'request_open');
  end if;

  insert into public.crew_requests (
    member_id, booking_id, flight_id, seat_label, kind, detail, status
  ) values (
    me.id, booking.id, booking.flight_id, booking.seat_label, p_kind, v_detail, 'received'
  )
  returning * into saved;

  return jsonb_build_object('ok', true, 'code', 'ok', 'request', private.crew_request_public(saved));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'request_open');
end;
$$;

create or replace function public.crew_requests_mine(p_secret text, p_token text)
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'requests', (
    select coalesce(jsonb_agg(private.crew_request_public(r) order by r.created_at desc), '[]')
    from public.crew_requests r
    where r.member_id = me.id
  ));
end;
$$;

create or replace function public.crew_request_cancel(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.crew_requests;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;

  select * into found
  from public.crew_requests
  where id = p_id::uuid and member_id = me.id
  for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;
  if found.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'already_cancelled');
  end if;
  if found.status <> 'received' then
    return jsonb_build_object('ok', false, 'code', 'cancel_closed');
  end if;

  update public.crew_requests
     set status = 'cancelled', cancelled_at = now(), updated_at = now()
   where id = found.id
   returning * into found;
  return jsonb_build_object('ok', true, 'code', 'ok', 'request', private.crew_request_public(found));
end;
$$;

create or replace function public.crew_request_admin_list(p_secret text, p_token text, p_scope text)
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
  if p_scope is null or p_scope not in ('open', 'completed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid_request');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'requests', (
    select coalesce(jsonb_agg(item order by created_at desc), '[]')
    from (
      select
        private.crew_request_public(r) || jsonb_build_object(
          'student_id', m.student_id,
          'member_name', m.name
        ) as item,
        r.created_at
      from public.crew_requests r
      join public.members m on m.id = r.member_id
      where (p_scope = 'open' and r.status in ('received', 'in_progress'))
         or (p_scope = 'completed' and r.status = 'completed')
         or (p_scope = 'cancelled' and r.status = 'cancelled')
      order by r.created_at desc
      limit 300
    ) listed
  ));
end;
$$;

create or replace function public.crew_request_admin_set_status(
  p_secret text, p_token text, p_id text, p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.crew_requests;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;
  if p_status is null or p_status not in ('in_progress', 'completed') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  select * into found from public.crew_requests where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;
  if p_status = 'in_progress' and found.status <> 'received' then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;
  if p_status = 'completed' and found.status not in ('received', 'in_progress') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  update public.crew_requests
     set status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end,
         updated_at = now()
   where id = found.id
   returning * into found;
  return jsonb_build_object('ok', true, 'code', 'ok', 'request', private.crew_request_public(found));
end;
$$;

create or replace function public.crew_request_admin_cancel(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.crew_requests;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;

  select * into found from public.crew_requests where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'request_not_found');
  end if;
  if found.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'already_cancelled');
  end if;
  if found.status = 'completed' then
    return jsonb_build_object('ok', false, 'code', 'cancel_closed');
  end if;

  update public.crew_requests
     set status = 'cancelled', cancelled_at = now(), updated_at = now()
   where id = found.id
   returning * into found;
  return jsonb_build_object('ok', true, 'code', 'ok', 'request', private.crew_request_public(found));
end;
$$;

revoke all on function private.crew_request_public(public.crew_requests) from public, anon, authenticated;

revoke all on function public.crew_request_bookings(text, text) from public, anon, authenticated;
revoke all on function public.crew_request_create(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.crew_requests_mine(text, text) from public, anon, authenticated;
revoke all on function public.crew_request_cancel(text, text, text) from public, anon, authenticated;
revoke all on function public.crew_request_admin_list(text, text, text) from public, anon, authenticated;
revoke all on function public.crew_request_admin_set_status(text, text, text, text) from public, anon, authenticated;
revoke all on function public.crew_request_admin_cancel(text, text, text) from public, anon, authenticated;

grant execute on function public.crew_request_bookings(text, text) to anon;
grant execute on function public.crew_request_create(text, text, text, text, text) to anon;
grant execute on function public.crew_requests_mine(text, text) to anon;
grant execute on function public.crew_request_cancel(text, text, text) to anon;
grant execute on function public.crew_request_admin_list(text, text, text) to anon;
grant execute on function public.crew_request_admin_set_status(text, text, text, text) to anon;
grant execute on function public.crew_request_admin_cancel(text, text, text) to anon;

notify pgrst, 'reload schema';
