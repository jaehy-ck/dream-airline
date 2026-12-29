-- Cabin menus and stock. Apply after 20261223210000_bookings.sql.
-- This step does not create orders. A later order table can block hard deletes.
-- Stock changes use a locked row and a delta. The stored quantity never goes below 0.

create table if not exists public.cabin_menus (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price_won integer not null,
  image_path text,
  stock integer not null default 0,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cabin_menus_name_check check (char_length(btrim(name)) between 1 and 40),
  constraint cabin_menus_description_check check (char_length(description) <= 200),
  constraint cabin_menus_price_check check (price_won >= 0),
  constraint cabin_menus_stock_check check (stock >= 0),
  constraint cabin_menus_image_path_check check (
    image_path is null
    or image_path ~ '^menus/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
  )
);

create index if not exists cabin_menus_available_idx
  on public.cabin_menus (is_available, name);

alter table public.cabin_menus enable row level security;
revoke all on table public.cabin_menus from public, anon, authenticated;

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
    'price_won', p_menu.price_won,
    'image_path', p_menu.image_path,
    'stock', p_menu.stock,
    'is_available', p_menu.is_available,
    -- Passengers may order only while the menu is on sale and stock remains.
    'orderable', p_menu.is_available and p_menu.stock > 0,
    'created_at', p_menu.created_at,
    'updated_at', p_menu.updated_at
  );
$$;

-- True when a later order-item table already references this menu.
create or replace function private.cabin_menu_has_orders(p_menu_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  found boolean := false;
begin
  if to_regclass('public.cabin_order_items') is null then
    return false;
  end if;
  execute 'select exists (select 1 from public.cabin_order_items where menu_id = $1)'
    into found
    using p_menu_id;
  return coalesce(found, false);
end;
$$;

-- Signed-in passengers see menus that are still on sale. Stopped menus are omitted.
create or replace function public.cabin_menus_list(p_secret text, p_token text)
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'menus', (
    select coalesce(jsonb_agg(private.cabin_menu_public(m) order by m.name, m.created_at), '[]')
    from public.cabin_menus m
    where m.is_available
  ));
end;
$$;

create or replace function public.cabin_menu_admin_list(p_secret text, p_token text)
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
  return jsonb_build_object('ok', true, 'code', 'ok', 'menus', (
    select coalesce(jsonb_agg(private.cabin_menu_public(m) order by m.created_at desc), '[]')
    from public.cabin_menus m
  ));
end;
$$;

create or replace function public.cabin_menu_admin_get(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  select * into found from public.cabin_menus where id = p_id::uuid;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
end;
$$;

-- Create when p_id is empty. Update changes name and description only.
-- Price, stock and sale state have their own functions.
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
  v_price integer;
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

  if coalesce(p_id, '') = '' then
    if coalesce(p_menu->>'priceWon', '') !~ '^[0-9]{1,7}$'
       or coalesce(p_menu->>'stock', '') !~ '^[0-9]{1,6}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid_menu');
    end if;
    v_price := (p_menu->>'priceWon')::integer;
    v_stock := (p_menu->>'stock')::integer;
    v_available := coalesce((p_menu->>'isAvailable')::boolean, true);
    insert into public.cabin_menus (name, description, price_won, stock, is_available)
    values (v_name, v_description, v_price, v_stock, v_available)
    returning * into found;
    return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
  end if;

  if p_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  update public.cabin_menus
     set name = v_name,
         description = v_description,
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

create or replace function public.cabin_menu_admin_set_price(
  p_secret text, p_token text, p_id text, p_price integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if p_price is null or p_price < 0 or p_price > 1000000 then
    return jsonb_build_object('ok', false, 'code', 'invalid_price');
  end if;
  update public.cabin_menus
     set price_won = p_price, updated_at = now()
   where id = p_id::uuid
   returning * into found;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
end;
$$;

-- Delta is required. A negative result is rejected and the row stays unchanged.
create or replace function public.cabin_menu_admin_adjust_stock(
  p_secret text, p_token text, p_id text, p_delta integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if p_delta is null or p_delta = 0 or p_delta < -100000 or p_delta > 100000 then
    return jsonb_build_object('ok', false, 'code', 'invalid_stock');
  end if;

  select * into found from public.cabin_menus where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if found.stock + p_delta < 0 then
    return jsonb_build_object('ok', false, 'code', 'stock_negative');
  end if;

  update public.cabin_menus
     set stock = found.stock + p_delta, updated_at = now()
   where id = found.id
   returning * into found;
  return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
end;
$$;

create or replace function public.cabin_menu_admin_set_available(
  p_secret text, p_token text, p_id text, p_available boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if p_available is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_menu');
  end if;
  update public.cabin_menus
     set is_available = p_available, updated_at = now()
   where id = p_id::uuid
   returning * into found;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  return jsonb_build_object('ok', true, 'code', 'ok', 'menu', private.cabin_menu_public(found));
end;
$$;

-- Hard delete only when no order item references the menu.
-- The previous image path is returned so the server can remove the stored file.
create or replace function public.cabin_menu_admin_delete(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;

  select * into found from public.cabin_menus where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if private.cabin_menu_has_orders(found.id) then
    return jsonb_build_object('ok', false, 'code', 'menu_has_orders');
  end if;

  delete from public.cabin_menus where id = found.id;
  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'menu', private.cabin_menu_public(found)
  );
end;
$$;

-- The server chooses the path. This only stores a path that already matches that format.
create or replace function public.cabin_menu_admin_set_image(
  p_secret text, p_token text, p_id text, p_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  found public.cabin_menus;
  v_old text;
begin
  if me.id is null then
    return jsonb_build_object('ok', false, 'code', 'signed_out');
  end if;
  if me.role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_id, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  if p_path is not null and p_path !~ '^menus/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_image');
  end if;
  if p_path is not null and split_part(p_path, '/', 2) <> p_id then
    return jsonb_build_object('ok', false, 'code', 'invalid_image');
  end if;

  select * into found from public.cabin_menus where id = p_id::uuid for update;
  if found.id is null then
    return jsonb_build_object('ok', false, 'code', 'menu_not_found');
  end if;
  v_old := found.image_path;

  update public.cabin_menus
     set image_path = p_path, updated_at = now()
   where id = found.id
   returning * into found;

  return jsonb_build_object(
    'ok', true,
    'code', 'ok',
    'menu', private.cabin_menu_public(found),
    'previous_image_path', v_old
  );
end;
$$;

revoke all on function private.cabin_menu_public(public.cabin_menus) from public, anon, authenticated;
revoke all on function private.cabin_menu_has_orders(uuid) from public, anon, authenticated;

revoke all on function public.cabin_menus_list(text, text) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_list(text, text) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_get(text, text, text) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_save(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_set_price(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_adjust_stock(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_set_available(text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_delete(text, text, text) from public, anon, authenticated;
revoke all on function public.cabin_menu_admin_set_image(text, text, text, text) from public, anon, authenticated;

grant execute on function public.cabin_menus_list(text, text) to anon;
grant execute on function public.cabin_menu_admin_list(text, text) to anon;
grant execute on function public.cabin_menu_admin_get(text, text, text) to anon;
grant execute on function public.cabin_menu_admin_save(text, text, text, jsonb) to anon;
grant execute on function public.cabin_menu_admin_set_price(text, text, text, integer) to anon;
grant execute on function public.cabin_menu_admin_adjust_stock(text, text, text, integer) to anon;
grant execute on function public.cabin_menu_admin_set_available(text, text, text, boolean) to anon;
grant execute on function public.cabin_menu_admin_delete(text, text, text) to anon;
grant execute on function public.cabin_menu_admin_set_image(text, text, text, text) to anon;

notify pgrst, 'reload schema';
