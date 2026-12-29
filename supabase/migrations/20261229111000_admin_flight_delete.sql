-- Admin flight delete. Apply after 20261224234500_auto_flight_times.sql.
-- A flight can be removed together with its bookings, orders, and crew requests.
-- Stock held by orders that were not cancelled is returned once.

create or replace function public.flight_admin_delete(p_secret text, p_token text, p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  me public.members := private.session_member(p_secret, p_token);
  v_id uuid;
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

  v_id := p_id::uuid;
  perform 1 from public.flights where id = v_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'flight_not_found');
  end if;

  update public.cabin_menus m
     set stock = m.stock + restored.qty,
         updated_at = now()
    from (
      select i.menu_id, sum(i.quantity)::integer as qty
      from public.cabin_order_items i
      join public.cabin_orders o on o.id = i.order_id
      where o.flight_id = v_id
        and o.status <> 'cancelled'
      group by i.menu_id
    ) restored
   where m.id = restored.menu_id;

  delete from public.crew_requests where flight_id = v_id;
  delete from public.cabin_order_items
   where order_id in (select id from public.cabin_orders where flight_id = v_id);
  delete from public.cabin_orders where flight_id = v_id;
  delete from public.bookings where flight_id = v_id;
  delete from public.flights where id = v_id;

  return jsonb_build_object('ok', true, 'code', 'ok');
end;
$$;

revoke all on function public.flight_admin_delete(text, text, text) from public, anon, authenticated;
grant execute on function public.flight_admin_delete(text, text, text) to anon;

notify pgrst, 'reload schema';
