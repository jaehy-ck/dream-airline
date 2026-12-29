-- Cabin food orders. Apply after 20261223220100_cabin_menu_storage.sql.
-- Order creation and stock deduction happen in one function.
-- Prices come from cabin_menus. Client prices are ignored.
-- A cancelled order restores stock once. Completed orders cannot be cancelled.

create table if not exists public.cabin_orders (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id),
  booking_id uuid not null references public.bookings (id),
  flight_id uuid not null references public.flights (id),
  seat_label text not null,
  status text not null check (status in ('received', 'preparing', 'completed', 'cancelled')),
  total_won integer not null check (total_won >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  cancelled_at timestamptz,
  stock_restored_at timestamptz,
  constraint cabin_orders_status_time_check check (
    (status in ('received', 'preparing') and completed_at is null and cancelled_at is null and stock_restored_at is null)
    or (status = 'completed' and completed_at is not null and cancelled_at is null and stock_restored_at is null)
    or (status = 'cancelled' and cancelled_at is not null and completed_at is null and stock_restored_at is not null)
  )
);

create table if not exists public.cabin_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.cabin_orders (id),
  menu_id uuid not null references public.cabin_menus (id),
  menu_name text not null,
  unit_price_won integer not null check (unit_price_won >= 0),
  quantity integer not null check (quantity between 1 and 20),
  line_total_won integer not null check (line_total_won >= 0),
  constraint cabin_order_items_line_check check (line_total_won = unit_price_won * quantity),
  constraint cabin_order_items_menu_once unique (order_id, menu_id)
);

create index if not exists cabin_orders_member_idx
  on public.cabin_orders (member_id, created_at desc);
create index if not exists cabin_orders_booking_idx
  on public.cabin_orders (booking_id, created_at desc);
create index if not exists cabin_orders_status_idx
  on public.cabin_orders (status, created_at desc);
create index if not exists cabin_order_items_order_idx
  on public.cabin_order_items (order_id);
create index if not exists cabin_order_items_menu_idx
  on public.cabin_order_items (menu_id);

alter table public.cabin_orders enable row level security;
alter table public.cabin_order_items enable row level security;
revoke all on table public.cabin_orders from public, anon, authenticated;
revoke all on table public.cabin_order_items from public, anon, authenticated;

create or replace function private.cabin_order_public(p_order public.cabin_orders)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select jsonb_build_object(
    'id', p_order.id,
    'booking_id', p_order.booking_id,
    'flight_id', p_order.flight_id,
    'seat_label', p_order.seat_label,
    'status', p_order.status,
    'total_won', p_order.total_won,
    'created_at', p_order.created_at,
    'updated_at', p_order.updated_at,
    'completed_at', p_order.completed_at,
    'cancelled_at', p_order.cancelled_at,
    'flight_number', f.flight_number,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id,
        'menu_id', i.menu_id,
        'menu_name', i.menu_name,
        'unit_price_won', i.unit_price_won,
        'quantity', i.quantity,
        'line_total_won', i.line_total_won
      ) order by i.menu_name, i.id), '[]')
      from public.cabin_order_items i
      where i.order_id = p_order.id
    )
  )
  from public.flights f
  where f.id = p_order.flight_id;
$$;

-- Own confirmed bookings that are inside the cabin service window.
create or replace function public.cabin_order_bookings(p_secret text, p_token text)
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

create or replace function public.cabin_order_confirm(
  p_secret text, p_token text, p_booking_id text, p_items jsonb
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
  saved public.cabin_orders;
  item jsonb;
  menu public.cabin_menus;
  v_menu_id uuid;
  v_qty integer;
  v_total integer := 0;
  v_ids uuid[] := '{}';
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_booking_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    return jsonb_build_object('ok', false, 'code', 'invalid_order');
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
    return jsonb_build_object('ok', false, 'code', 'order_closed');
  end if;

  -- Validate every line before locking stock. Prices in the request are ignored.
  for item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(item) <> 'object'
       or coalesce(item->>'menuId', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       or coalesce(item->>'quantity', '') !~ '^[0-9]{1,2}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid_order');
    end if;
    v_menu_id := (item->>'menuId')::uuid;
    v_qty := (item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 20 or v_menu_id = any (v_ids) then
      return jsonb_build_object('ok', false, 'code', 'invalid_order');
    end if;
    v_ids := array_append(v_ids, v_menu_id);
  end loop;

  -- Lock menus in id order so concurrent orders cannot deadlock or oversell.
  perform 1
  from public.cabin_menus
  where id = any (v_ids)
  order by id
  for update;

  if (select count(*) from public.cabin_menus where id = any (v_ids)) <> cardinality(v_ids) then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_menu_id := (item->>'menuId')::uuid;
    v_qty := (item->>'quantity')::integer;
    select * into menu from public.cabin_menus where id = v_menu_id;
    if not menu.is_available then
      return jsonb_build_object('ok', false, 'code', 'menu_unavailable');
    end if;
    if menu.stock < v_qty then
      return jsonb_build_object('ok', false, 'code', 'stock_short');
    end if;
    v_total := v_total + menu.price_won * v_qty;
  end loop;

  insert into public.cabin_orders (member_id, booking_id, flight_id, seat_label, status, total_won)
  values (me.id, booking.id, booking.flight_id, booking.seat_label, 'received', v_total)
  returning * into saved;

  for item in select value from jsonb_array_elements(p_items)
  loop
    v_menu_id := (item->>'menuId')::uuid;
    v_qty := (item->>'quantity')::integer;
    select * into menu from public.cabin_menus where id = v_menu_id;
    insert into public.cabin_order_items (order_id, menu_id, menu_name, unit_price_won, quantity, line_total_won)
    values (saved.id, menu.id, menu.name, menu.price_won, v_qty, menu.price_won * v_qty);
    update public.cabin_menus
       set stock = stock - v_qty, updated_at = now()
     where id = menu.id;
  end loop;

  return jsonb_build_object('ok', true, 'code', 'ok', 'order', private.cabin_order_public(saved));
end;
$$;

create or replace function public.cabin_orders_mine(p_secret text, p_token text)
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'orders', (
    select coalesce(jsonb_agg(private.cabin_order_public(o) order by o.created_at desc), '[]')
    from public.cabin_orders o
    where o.member_id = me.id
  ));
end;
$$;

-- Restore stock once. A second cancel returns already_cancelled and does not add stock again.
create or replace function private.cabin_order_cancel_locked(p_order public.cabin_orders)
returns public.cabin_orders
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  saved public.cabin_orders;
begin
  perform 1
  from public.cabin_menus m
  where m.id in (select i.menu_id from public.cabin_order_items i where i.order_id = p_order.id)
  order by m.id
  for update;

  update public.cabin_menus m
     set stock = m.stock + i.quantity,
         updated_at = now()
    from public.cabin_order_items i
   where i.order_id = p_order.id
     and m.id = i.menu_id;

  update public.cabin_orders
     set status = 'cancelled',
         cancelled_at = now(),
         stock_restored_at = now(),
         updated_at = now()
   where id = p_order.id
   returning * into saved;
  return saved;
end;
$$;

create or replace function public.cabin_order_cancel(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_orders;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;

  select * into found
  from public.cabin_orders
  where id = p_id::uuid and member_id = me.id
  for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if found.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'already_cancelled');
  end if;
  if found.status <> 'received' then
    return jsonb_build_object('ok', false, 'code', 'cancel_closed');
  end if;

  found := private.cabin_order_cancel_locked(found);
  return jsonb_build_object('ok', true, 'code', 'ok', 'order', private.cabin_order_public(found));
end;
$$;

create or replace function public.cabin_order_admin_list(p_secret text, p_token text, p_scope text)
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
  if p_scope not in ('open', 'completed', 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'invalid_order');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'orders', (
    select coalesce(jsonb_agg(item order by created_at desc), '[]')
    from (
      select
        private.cabin_order_public(o) || jsonb_build_object(
          'student_id', m.student_id,
          'member_name', m.name
        ) as item,
        o.created_at
      from public.cabin_orders o
      join public.members m on m.id = o.member_id
      where (p_scope = 'open' and o.status in ('received', 'preparing'))
         or (p_scope = 'completed' and o.status = 'completed')
         or (p_scope = 'cancelled' and o.status = 'cancelled')
      order by o.created_at desc
      limit 300
    ) listed
  ));
end;
$$;

create or replace function public.cabin_order_admin_set_status(
  p_secret text, p_token text, p_id text, p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_orders;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if p_status not in ('preparing', 'completed') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  select * into found from public.cabin_orders where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if p_status = 'preparing' and found.status <> 'received' then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;
  if p_status = 'completed' and found.status not in ('received', 'preparing') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;

  update public.cabin_orders
     set status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end,
         updated_at = now()
   where id = found.id
   returning * into found;
  return jsonb_build_object('ok', true, 'code', 'ok', 'order', private.cabin_order_public(found));
end;
$$;

create or replace function public.cabin_order_admin_cancel(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_orders;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;

  select * into found from public.cabin_orders where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if found.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', 'already_cancelled');
  end if;
  if found.status = 'completed' then
    return jsonb_build_object('ok', false, 'code', 'cancel_closed');
  end if;

  found := private.cabin_order_cancel_locked(found);
  return jsonb_build_object('ok', true, 'code', 'ok', 'order', private.cabin_order_public(found));
end;
$$;

revoke all on function private.cabin_order_public(public.cabin_orders) from public, anon, authenticated;
revoke all on function private.cabin_order_cancel_locked(public.cabin_orders) from public, anon, authenticated;

revoke all on function public.cabin_order_bookings(text, text) from public, anon, authenticated;
revoke all on function public.cabin_order_confirm(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cabin_orders_mine(text, text) from public, anon, authenticated;
revoke all on function public.cabin_order_cancel(text, text, text) from public, anon, authenticated;
revoke all on function public.cabin_order_admin_list(text, text, text) from public, anon, authenticated;
revoke all on function public.cabin_order_admin_set_status(text, text, text, text) from public, anon, authenticated;
revoke all on function public.cabin_order_admin_cancel(text, text, text) from public, anon, authenticated;

grant execute on function public.cabin_order_bookings(text, text) to anon;
grant execute on function public.cabin_order_confirm(text, text, text, jsonb) to anon;
grant execute on function public.cabin_orders_mine(text, text) to anon;
grant execute on function public.cabin_order_cancel(text, text, text) to anon;
grant execute on function public.cabin_order_admin_list(text, text, text) to anon;
grant execute on function public.cabin_order_admin_set_status(text, text, text, text) to anon;
grant execute on function public.cabin_order_admin_cancel(text, text, text) to anon;

notify pgrst, 'reload schema';
