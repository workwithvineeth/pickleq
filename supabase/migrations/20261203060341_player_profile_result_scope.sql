-- Optional presentation scope belongs to the canonical identity and survives a claim.
-- Tournament and referee records remain complete; only Studio projections are scoped.
alter table public.player_studio_profiles
 add column result_tournament_id uuid references public.tournaments(id),
 add column result_kind text check(result_kind in ('singles','doubles'));
create index player_studio_profiles_result_tournament_idx on public.player_studio_profiles(result_tournament_id);

-- Internal helper only: public/owner RPCs retain their existing access and claim checks.
create function public.studio_result_in_scope(p_profile uuid,p_tournament uuid,p_kind text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_profile is null or exists(select 1 from public.player_studio_profiles s where s.id=p_profile
  and (s.result_tournament_id is null or s.result_tournament_id=p_tournament)
  and (s.result_kind is null or s.result_kind=p_kind))
$$;
revoke all on function public.studio_result_in_scope(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.studio_match_summary(p_player uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with mine as (
  select m.winner,(p_player=any(m.side_a)) as on_a,t.id as tid,t.name,t.start_date
  from public.club_matches m join public.tournaments t on t.id=m.tournament_id
  join public.club_players p on p.id=p_player left join public.divisions d on d.id=m.division_id
  where m.status='done' and m.winner is not null and t.cancelled_at is null
   and cardinality(m.side_a)>0 and cardinality(m.side_b)>0 and p_player=any(m.side_a||m.side_b)
   and public.studio_result_in_scope(p.studio_profile_id,m.tournament_id,coalesce(d.kind,case when cardinality(m.side_a)=2 then 'doubles' else 'singles' end))
 ) select jsonb_build_object('matches',(select count(*) from mine),
  'wins',(select count(*) from mine where (winner='A')=on_a),
  'tournaments',coalesce((select jsonb_agg(jsonb_build_object('name',x.name,'date',x.start_date) order by x.start_date desc)
   from(select distinct tid,name,start_date from mine)x),'[]'::jsonb))
$$;

create or replace function public.rallyq_public_player(p_player uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare profile uuid; p public.club_players; c public.clubs; history jsonb; active_events jsonb; profile_owner uuid; cover text; name text; consent public.profile_sharing; shared jsonb:='{}';
begin
 select id,display_name into profile,name from public.player_studio_profiles where id=p_player;
 if profile is null then select studio_profile_id into profile from public.club_players where id=p_player and not sample; end if;
 if profile is null or not public.studio_profile_visible(profile) then return null; end if;
 select * into p from public.club_players where id=public.studio_profile_public_roster(profile);
 select * into c from public.clubs where id=p.club_id;
 name:=p.name;
 select coalesce(jsonb_agg(row order by row->>'played_on' desc,row->>'id'),'[]') into history from (
  select distinct on(m.id) jsonb_build_object('id',m.id,'club',mc.name,'tournament',t.name,'tournament_id',t.id,
   'division',d.name,'kind',d.kind,'stage',m.stage,'played_on',coalesce(m.played_on,t.start_date),'format',m.format,'games',m.games,'winner',m.winner,
   'my_side',case when r.id=any(m.side_a) then 'A' else 'B' end,'me',r.id,
   'side_a',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by array_position(m.side_a,x.id)),'[]') from public.club_players x where x.id=any(m.side_a)),
   'side_b',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name) order by array_position(m.side_b,x.id)),'[]') from public.club_players x where x.id=any(m.side_b))) row
  from public.club_players r join public.club_matches m on r.id=any(m.side_a||m.side_b)
  join public.tournaments t on t.id=m.tournament_id join public.clubs mc on mc.id=m.club_id left join public.divisions d on d.id=m.division_id
  where r.studio_profile_id=profile and not r.sample and not mc.is_test and t.is_public and t.approval='approved' and t.cancelled_at is null
   and public.studio_result_in_scope(profile,m.tournament_id,coalesce(d.kind,case when cardinality(m.side_a)=2 then 'doubles' else 'singles' end))
   and m.status='done' and m.winner is not null and cardinality(m.side_a)>0 and cardinality(m.side_b)>0 and jsonb_array_length(m.games)>0
  order by m.id,r.id
 ) h;
 select coalesce(jsonb_agg(to_jsonb(e)),'[]') into active_events from (
  select t.public_slug as slug,jsonb_agg(distinct m.id) as match_ids from public.club_players r
   join public.club_matches m on r.id=any(m.side_a||m.side_b) join public.tournaments t on t.id=m.tournament_id join public.clubs ac on ac.id=m.club_id left join public.divisions ad on ad.id=m.division_id
   where not ac.is_test and r.studio_profile_id=profile and not r.sample and t.is_public and t.approval='approved' and t.cancelled_at is null
    and public.studio_result_in_scope(profile,m.tournament_id,coalesce(ad.kind,case when cardinality(m.side_a)=2 then 'doubles' else 'singles' end))
    and t.status='live' and m.status in('scheduled','live') and t.public_slug is not null group by t.public_slug
 ) e;
 select user_id into profile_owner from public.club_players where studio_profile_id=profile and user_id is not null limit 1;
 select o.name into cover from storage.objects o where o.bucket_id='player-public-covers' and o.name=profile_owner::text||'/cover.jpg';
 select * into consent from public.profile_sharing where player=profile_owner;
 if consent.training_hours then
  shared:=shared||jsonb_build_object('training_hours',(select round(coalesce(sum(minutes),0)::numeric/60,1) from public.practice_sessions where player=profile_owner and kind in('drill','training')));
 end if;
 if consent.goals_badges then
  shared:=shared||jsonb_build_object('goals_badges',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'target',target,'progress',progress,'due',due) order by created_at),'[]') from public.player_goals where player=profile_owner));
 end if;
 return jsonb_build_object('player_id',p.id,'profile_id',profile,'roster_ids',(select jsonb_agg(id) from public.club_players where studio_profile_id=profile),
  'name',name,'club',c.name,'city',c.city,'dupr_singles',p.dupr_singles,'dupr_doubles',p.dupr_doubles,
  'official',history,'live_events',active_events,'cover_path',cover,'shared',shared,
  'claimed',profile_owner is not null,'mine',profile_owner=(select auth.uid()));
end $$;

create or replace function public.studio_official_history() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(row order by row->>'played_on' desc,row->>'id'),'[]') from (
  select distinct on(row->>'id') row from (
   select value as row from jsonb_array_elements(public.studio_claimed_roster_history())
   union all
   select h.value as row from (select distinct studio_profile_id from public.club_players
     where user_id=(select auth.uid()) and claimed_at is not null and studio_profile_id is not null) mine
    cross join lateral jsonb_array_elements(coalesce(public.rallyq_public_player(mine.studio_profile_id)->'official','[]')) h
  ) history order by row->>'id'
 ) deduplicated where exists(select 1 from public.club_matches m join public.clubs c on c.id=m.club_id join public.club_players r on r.id::text=row->>'me' left join public.divisions d on d.id=m.division_id where m.id::text=row->>'id' and not c.is_test
  and public.studio_result_in_scope(r.studio_profile_id,m.tournament_id,coalesce(d.kind,row->>'kind',case when cardinality(m.side_a)=2 then 'doubles' else 'singles' end)))
$$;

