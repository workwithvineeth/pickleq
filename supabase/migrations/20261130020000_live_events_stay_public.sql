-- A live event stays on the public board (and Home's "Live now") until it is marked done,
-- even when it runs past the day after its start date. Before, public_events dropped any
-- event whose start_date was older than yesterday (IST), live or not.
create or replace function public.public_events(p_include_test boolean default false)
returns jsonb
language sql
stable security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(public.event_json(t, false) order by t.start_date, t.start_time, t.name), '[]'::jsonb)
  from public.tournaments t join public.clubs c on c.id = t.club_id
  where t.listing <> 'none' and t.listing_status = 'approved'
    and (t.start_date >= (now() at time zone 'Asia/Kolkata')::date - 1 or t.status = 'live')
    and t.status <> 'done' and (not c.is_test or p_include_test)
$function$;
