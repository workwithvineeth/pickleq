-- The existing platform-controlled is_test flag separates CI fixtures from player identities.
-- Keep test rows available to the robot, but never suggest or publish them as real player profiles.

create or replace function public.studio_profile_visible(p_profile uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.club_players p join public.club_matches m on p.id=any(m.side_a||m.side_b)
  join public.tournaments t on t.id=m.tournament_id join public.clubs c on c.id=p.club_id
  where not c.is_test and p.studio_profile_id=p_profile and not p.sample and t.is_public and t.approval='approved' and t.cancelled_at is null)
$$;

create or replace function public.studio_profile_anchor(p_profile uuid) returns uuid language sql stable security definer set search_path='' as $$
 select p.id from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=p_profile and not p.sample and not c.is_test order by p.created_at,p.id limit 1
$$;

create or replace function public.studio_profile_public_roster(p_profile uuid) returns uuid language sql stable security definer set search_path='' as $$
 select p.id from public.club_players p join public.clubs c on c.id=p.club_id where not c.is_test and p.studio_profile_id=p_profile and not p.sample
  and exists(select 1 from public.club_matches m join public.tournaments t on t.id=m.tournament_id
   where p.id=any(m.side_a||m.side_b) and t.is_public and t.approval='approved' and t.cancelled_at is null)
 order by p.created_at,p.id limit 1
$$;

create or replace function public.studio_dupr_profile(p_dupr text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.player_studio_profiles; anchor uuid; visible boolean; mine boolean; claimed boolean;
begin
 if upper(btrim(p_dupr)) !~ '^[A-Z0-9-]{3,20}$' then return null; end if;
 select * into s from public.player_studio_profiles where dupr_id=upper(btrim(p_dupr));
 if s.id is null or not exists(select 1 from public.club_players where studio_profile_id=s.id) then return null; end if;
 anchor:=public.studio_profile_anchor(s.id); if anchor is null then return null; end if; visible:=public.studio_profile_visible(s.id);
 select exists(select 1 from public.club_players where studio_profile_id=s.id and user_id=(select auth.uid())),
  exists(select 1 from public.club_players where studio_profile_id=s.id and user_id is not null) into mine,claimed;
 return jsonb_build_object('profile_id',s.id,'name',case when visible then (select name from public.club_players where id=public.studio_profile_public_roster(s.id)) when public.studio_may_claim(anchor) then s.display_name else 'Existing player' end,
  'public',visible,'mine',mine,'claimed',claimed,'can_claim',not claimed and public.studio_may_claim(anchor));
end $$;

create or replace function public.studio_claim(p_token text,p_player uuid,p_use_in_stats boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target public.club_players; anchor uuid; result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
 if nullif(btrim(p_token),'') is not null then
  select p.* into target from public.player_claim_links l join public.club_players p on p.id=l.player_id where l.token=btrim(p_token);
 else select * into target from public.club_players where id=p_player; end if;
 if exists(select 1 from public.clubs where id=target.club_id and is_test) then raise exception 'Test-club results cannot be claimed as a player profile.'; end if;
 if target.studio_profile_id is not null then
  perform 1 from public.player_studio_profiles where id=target.studio_profile_id for update;
  anchor:=public.studio_profile_anchor(target.studio_profile_id);
  if nullif(btrim(p_token),'') is null and anchor<>target.id and not public.studio_may_claim(anchor) then
   raise exception 'This DUPR ID already has a Player Studio. Claim the existing profile with its original entry email or organiser claim link.';
  end if;
 end if;
 result:=public.studio_claim_roster(p_token,p_player,p_use_in_stats);
 return result;
end $$;

create or replace function public.studio_my_players() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'profile_id',p.studio_profile_id,'name',p.name,'club',c.name,
  'claimed_at',p.claimed_at,'dupr_singles',p.dupr_singles,'dupr_doubles',p.dupr_doubles,
  'roster_ids',(select jsonb_agg(x.id) from public.club_players x where x.studio_profile_id=p.studio_profile_id)) order by p.claimed_at desc nulls last),'[]')
 from public.club_players p join public.clubs c on c.id=p.club_id
 where not c.is_test and p.user_id=(select auth.uid()) and p.claimed_at is not null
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
   and m.status='done' and m.winner is not null and cardinality(m.side_a)>0 and cardinality(m.side_b)>0 and jsonb_array_length(m.games)>0
  order by m.id,r.id
 ) h;
 select coalesce(jsonb_agg(to_jsonb(e)),'[]') into active_events from (
  select t.public_slug as slug,jsonb_agg(distinct m.id) as match_ids from public.club_players r
   join public.club_matches m on r.id=any(m.side_a||m.side_b) join public.tournaments t on t.id=m.tournament_id join public.clubs ac on ac.id=m.club_id
   where not ac.is_test and r.studio_profile_id=profile and not r.sample and t.is_public and t.approval='approved' and t.cancelled_at is null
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
 ) deduplicated where exists(select 1 from public.club_matches m join public.clubs c on c.id=m.club_id where m.id::text=row->>'id' and not c.is_test)
$$;

create or replace function public.studio_found_players() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'name',p.name,'club',c.name)||public.studio_match_summary(p.id)),'[]')
 from public.club_players p join public.clubs c on c.id=p.club_id
 where not c.is_test and p.user_id is null and not p.sample and public.studio_may_claim(p.id)
 and p.id=public.studio_profile_anchor(p.studio_profile_id)
 and (p.id in(select e.player_ids[1] from public.registrations r join public.entries e on e.id=r.entry_id where r.user_id=(select auth.uid()) and r.source='online')
 or p.id in(select x.player_id from public.club_player_emails x where x.email=lower(coalesce((select auth.jwt())->>'email',''))))
$$;
