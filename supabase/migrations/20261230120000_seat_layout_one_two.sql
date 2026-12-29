-- Cabin layout: left 1 seat, right 2 seats, 4 rows (08-11). 12 seats.
-- Flights that already have any booking keep their current seats, because
-- bookings point at flight_seats (flight_id, label).

do $$
declare
  new_layout jsonb := '{"firstRow": 8, "rows": 4, "blocks": ["A", "BC"], "missing": []}'::jsonb;
  flight record;
begin
  for flight in
    select f.id
    from public.flights f
    where not exists (
      select 1 from public.bookings b where b.flight_id = f.id
    )
  loop
    update public.flights
       set seat_layout = new_layout,
           seat_count = 12,
           updated_at = now()
     where id = flight.id;

    delete from public.flight_seats where flight_id = flight.id;

    insert into public.flight_seats (flight_id, label, row_number, column_letter, status)
    select flight.id, s.label, s.row_number, s.column_letter, 'available'
    from private.expand_seats(new_layout) s;
  end loop;
end $$;
