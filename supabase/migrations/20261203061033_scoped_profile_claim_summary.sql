-- A scoped profile may select a tournament from a different roster than its original verifier.
-- Keep verification on the immutable original roster, while previewing the selected profile results.
create or replace function public.studio_match_summary(p_player uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with mine as (
  select distinct on(m.id) m.winner,(r.id=any(m.side_a)) as on_a,t.id as tid,t.name,t.start_date
  from public.club_players p left join public.player_studio_profiles s on s.id=p.studio_profile_id
  join public.club_players r on r.id=p_player or(r.studio_profile_id=s.id and(s.result_tournament_id is not null or s.result_kind is not null))
  join public.club_matches m on r.id=any(m.side_a||m.side_b)
  join public.tournaments t on t.id=m.tournament_id left join public.divisions d on d.id=m.division_id
  where p.id=p_player and m.status='done' and m.winner is not null and t.cancelled_at is null
   and cardinality(m.side_a)>0 and cardinality(m.side_b)>0
   and public.studio_result_in_scope(p.studio_profile_id,m.tournament_id,coalesce(d.kind,case when cardinality(m.side_a)=2 then 'doubles' else 'singles' end))
  order by m.id,r.id
 ) select jsonb_build_object('matches',(select count(*) from mine),
  'wins',(select count(*) from mine where (winner='A')=on_a),
  'tournaments',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'date',x.start_date) order by x.start_date desc)
   from(select distinct tid,name,start_date from mine)x),'[]'::jsonb))
$$;
