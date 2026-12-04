-- Studio cutouts: player covers may be transparent WebP or PNG (background removed on the phone), not only JPEG.
-- Paths and policies are unchanged (still <user id>/cover.jpg, owner-only writes); size limit stays 1 MB.
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp']
 where id in ('player-photos','player-public-covers');
