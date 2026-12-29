-- Public read for menu photos. Uploads and deletes stay on the server.
-- Apply after 20261223220000_cabin_menus.sql.
-- The service role key bypasses these policies. Do not grant write access to anon.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cabin-menu-images',
  'cabin-menu-images',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists cabin_menu_images_public_read on storage.objects;
create policy cabin_menu_images_public_read
on storage.objects
for select
to public
using (bucket_id = 'cabin-menu-images');
