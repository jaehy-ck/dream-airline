-- Menu kind and one-food/one-drink limit. Apply after 20261223260000_ended_bookings.sql.
-- Existing menu prices stay stored. New menus are saved with price 0.
-- A passenger may order one food and one drink per booking. Cancelled orders do not count.

alter table public.cabin_menus
  add column if not exists kind text;

update public.cabin_menus
   set kind = 'drink'
 where kind is null
   and name ~* '(음료|주스|drink|커피|cola|콜라)';

update public.cabin_menus
   set kind = 'food'
 where kind is null;

alter table public.cabin_menus
  alter column kind set default 'food',
  alter column kind set not null;

alter table public.cabin_menus
  drop constraint if exists cabin_menus_kind_check;

alter table public.cabin_menus
  add constraint cabin_menus_kind_check check (kind in ('food', 'drink'));

create or replace function private.cabin_menu_public(p_menu public.cabin_menus)
returns jsonb
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select jsonb_build_object(
    'id', p_menu.id,
    'name', p_menu.name,
    'description', p_menu.description,
    'kind', p_menu.kind,
    'price_won', p_menu.price_won,
    'image_path', p_menu.image_path,
    'stock', p_menu.stock,
    'is_available', p_menu.is_available,
    'orderable', p_menu.is_available and p_menu.stock > 0,
    'created_at', p_menu.created_at,
    'updated_at', p_menu.updated_at
  );
$$;

create or replace function public.cabin_menu_admin_save(
  p_secret text, p_token text, p_id text, p_menu jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
  v_name text := btrim(coalesce(p_menu->>'name', ''));
  v_description text := btrim(coalesce(p_menu->>'description', ''));
  v_kind text := coalesce(p_menu->>'kind', '');
  v_stock integer;
  v_available boolean;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_name = '' or char_length(v_name) > 40 or char_length(v_description) > 200 then
    return jsonb_build_object('ok', false, 'code', 'invalid_menu');
  end if;
  if v_kind not in ('food', 'drink') then
    return jsonb_build_object('ok', false, 'code', 'invalid_menu');
  end if;

  if coalesce(p_id, '') = '' then
    if coalesce(p_menu->>'stock', '') !~ '^[0-9]{1,6}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid_menu');
    end if;
    v_stock := (p_menu->>'stock')::integer;
    v_available := coalesce((p_menu->>'isAvailable')::boolean, true);
    insert into public.cabin_menus (name, description, kind, price_won, stock, is_available)
    values (v_name, v_description, v_kind, 0, v_stock, v_available)
    returning * into found;
    return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
  end if;

  if p_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  update public.cabin_menus
     set name = v_name,
         description = v_description,
         kind = v_kind,
         updated_at = now()
   where id = p_id::uuid
   returning * into found;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
exception
  when check_violation then
    return jsonb_build_object('ok', false, 'code', 'invalid_menu');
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
  v_kinds text[] := '{}';
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if coalesce(p_booking_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'booking_not_found');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 2 then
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

  for item in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(item) <> 'object'
       or coalesce(item->>'menuId', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
       or coalesce(item->>'quantity', '') !~ '^[0-9]{1,2}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid_order');
    end if;
    v_menu_id := (item->>'menuId')::uuid;
    v_qty := (item->>'quantity')::integer;
    if v_qty <> 1 or v_menu_id = any (v_ids) then
      return jsonb_build_object('ok', false, 'code', 'order_limit');
    end if;
    v_ids := array_append(v_ids, v_menu_id);
  end loop;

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
    if menu.kind = any (v_kinds) then
      return jsonb_build_object('ok', false, 'code', 'order_limit');
    end if;
    if exists (
      select 1
      from public.cabin_orders o
      join public.cabin_order_items i on i.order_id = o.id
      join public.cabin_menus m on m.id = i.menu_id
      where o.member_id = me.id
        and o.booking_id = booking.id
        and o.status <> 'cancelled'
        and m.kind = menu.kind
    ) then
      return jsonb_build_object('ok', false, 'code', 'order_limit');
    end if;
    v_kinds := array_append(v_kinds, menu.kind);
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

revoke all on function private.cabin_menu_public(public.cabin_menus) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_save(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cabin_order_confirm(text, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.cabin_menu_admin_save(text, text, text, jsonb) to anon;
grant execute on function public.cabin_order_confirm(text, text, text, jsonb) to anon;

notify pgrst, 'reload schema';
