begin;
select case when (select bool_and(allowed_mime_types @> array['image/jpeg','image/png','image/webp'] and file_size_limit<=1048576) from storage.buckets where id in ('player-photos','player-public-covers')) then 'ok covers accept cutouts' else 'FAIL cover buckets' end;
rollback;
