-- A Studio identity is global; tournament roster rows remain owned by their clubs.
-- A DUPR ID identifies a profile, never the person authorised to claim it.
create table public.player_studio_profiles (
 id uuid primary key default gen_random_uuid(),
 dupr_id text unique check (dupr_id is null or (dupr_id=upper(btrim(dupr_id)) and dupr_id ~ '^[A-Z0-9-]{3,20}$')),
 display_name text not null check (char_length(display_name) between 1 and 60),
 created_at timestamptz not null default now()
);
alter table public.player_studio_profiles enable row level security;
revoke all on public.player_studio_profiles from public,anon,authenticated;
alter table public.club_players add column studio_profile_id uuid references public.player_studio_profiles(id);
create index club_players_studio_profile_idx on public.club_players(studio_profile_id);

-- Abort, rather than merge two accounts, if old data has competing owners.
do $$ begin
 if exists(select 1 from public.club_players where not sample and nullif(btrim(dupr_id),'') is not null
   group by upper(btrim(dupr_id)) having count(distinct user_id)>1) then
  raise exception 'Conflicting DUPR owners must be reviewed before creating Studio identities';
 end if;
end $$;
insert into public.player_studio_profiles(dupr_id,display_name)
 select upper(btrim(dupr_id)),(array_agg(name order by char_length(name) desc,created_at,id))[1]
 from public.club_players where not sample and nullif(btrim(dupr_id),'') is not null group by upper(btrim(dupr_id));
update public.club_players p set studio_profile_id=s.id from public.player_studio_profiles s
 where not p.sample and upper(btrim(p.dupr_id))=s.dupr_id;
do $$ declare p record; profile uuid; begin
 for p in select id,name from public.club_players where not sample and studio_profile_id is null loop
  insert into public.player_studio_profiles(display_name) values(p.name) returning id into profile;
  update public.club_players set studio_profile_id=profile where id=p.id;
 end loop;
end $$;

-- All roster write paths (draws, imports, late entries and staff corrections) use the same lock and identity.
create function public.studio_link_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare profile uuid; key text; owner uuid; previous uuid;
begin
 if new.sample then new.studio_profile_id:=null; return new; end if;
 key:=nullif(upper(btrim(new.dupr_id)),''); new.dupr_id:=key;
 if tg_op='UPDATE' then
  previous:=old.studio_profile_id;
  if old.user_id is not null and key is distinct from nullif(upper(btrim(old.dupr_id)),'') then
   raise exception 'This player is already claimed. Ask RallyQ to verify a DUPR ID correction.';
  end if;
  if key is not distinct from nullif(upper(btrim(old.dupr_id)),'') and previous is not null then profile:=previous; end if;
 end if;
 if profile is null and key is not null then
  insert into public.player_studio_profiles(dupr_id,display_name) values(key,new.name)
   on conflict(dupr_id) do update set dupr_id=excluded.dupr_id returning id into profile;
 end if;
 if profile is null then insert into public.player_studio_profiles(display_name) values(new.name) returning id into profile; end if;
 perform 1 from public.player_studio_profiles where id=profile for update;
 select user_id into owner from public.club_players where studio_profile_id=profile and id<>new.id and user_id is not null limit 1;
 if new.user_id is not null and owner is not null and owner<>new.user_id then
  raise exception 'This DUPR ID already has a claimed Player Studio. Open the existing profile or contact the organiser.';
 end if;
 new.studio_profile_id:=profile;
 return new;
end $$;
revoke all on function public.studio_link_identity() from public,anon,authenticated;
create trigger studio_identity_link before insert or update on public.club_players for each row execute function public.studio_link_identity();

-- A missing ID can be added later. Once no roster uses an old identity, release its old ID without deleting history.
create function public.studio_release_unused_identity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.studio_profile_id is distinct from new.studio_profile_id then
  update public.player_studio_profiles s set dupr_id=null where s.id=old.studio_profile_id
   and not exists(select 1 from public.club_players p where p.studio_profile_id=s.id);
 end if;
 return new;
end $$;
revoke all on function public.studio_release_unused_identity() from public,anon,authenticated;
create trigger studio_identity_release after update of studio_profile_id on public.club_players for each row execute function public.studio_release_unused_identity();

create function public.studio_profile_visible(p_profile uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.club_players p join public.club_matches m on p.id=any(m.side_a||m.side_b)
  join public.tournaments t on t.id=m.tournament_id
  where p.studio_profile_id=p_profile and not p.sample and t.is_public and t.approval='approved' and t.cancelled_at is null)
$$;
create function public.studio_profile_anchor(p_profile uuid) returns uuid language sql stable security definer set search_path='' as $$
 select id from public.club_players where studio_profile_id=p_profile and not sample order by created_at,id limit 1
$$;
create function public.studio_profile_public_roster(p_profile uuid) returns uuid language sql stable security definer set search_path='' as $$
 select p.id from public.club_players p where p.studio_profile_id=p_profile and not p.sample
  and exists(select 1 from public.club_matches m join public.tournaments t on t.id=m.tournament_id
   where p.id=any(m.side_a||m.side_b) and t.is_public and t.approval='approved' and t.cancelled_at is null)
 order by p.created_at,p.id limit 1
$$;
revoke all on function public.studio_profile_visible(uuid),public.studio_profile_anchor(uuid),public.studio_profile_public_roster(uuid) from public,anon,authenticated;

-- Public search never returns contact details or private-club rosters.
create function public.studio_search_profiles(p_query text default '',p_limit integer default 24) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(row),'[]') from (
  select jsonb_build_object('profile_id',s.id,'name',p.name,'club',c.name,
   'claimed',exists(select 1 from public.club_players x where x.studio_profile_id=s.id and x.user_id is not null),
   'mine',exists(select 1 from public.club_players x where x.studio_profile_id=s.id and x.user_id=(select auth.uid()))) as row
  from public.player_studio_profiles s join public.club_players p on p.id=public.studio_profile_public_roster(s.id)
  join public.clubs c on c.id=p.club_id
  where public.studio_profile_visible(s.id) and (nullif(btrim(p_query),'') is null
   or position(lower(left(btrim(p_query),80)) in lower(p.name))>0 or s.dupr_id=upper(btrim(p_query)))
  order by p.name,s.id limit least(greatest(coalesce(p_limit,24),1),100)
 ) profiles
$$;
revoke all on function public.studio_search_profiles(text,integer) from public,anon,authenticated;
grant execute on function public.studio_search_profiles(text,integer) to anon,authenticated;

-- Lookup is informational only. A duplicate ID cannot create another global identity or transfer an account.
create function public.studio_dupr_profile(p_dupr text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.player_studio_profiles; anchor uuid; visible boolean; mine boolean; claimed boolean;
begin
 if upper(btrim(p_dupr)) !~ '^[A-Z0-9-]{3,20}$' then return null; end if;
 select * into s from public.player_studio_profiles where dupr_id=upper(btrim(p_dupr));
 if s.id is null or not exists(select 1 from public.club_players where studio_profile_id=s.id) then return null; end if;
 anchor:=public.studio_profile_anchor(s.id); visible:=public.studio_profile_visible(s.id);
 select exists(select 1 from public.club_players where studio_profile_id=s.id and user_id=(select auth.uid())),
  exists(select 1 from public.club_players where studio_profile_id=s.id and user_id is not null) into mine,claimed;
 return jsonb_build_object('profile_id',s.id,'name',case when visible then (select name from public.club_players where id=public.studio_profile_public_roster(s.id)) when public.studio_may_claim(anchor) then s.display_name else 'Existing player' end,
  'public',visible,'mine',mine,'claimed',claimed,'can_claim',not claimed and public.studio_may_claim(anchor));
end $$;
revoke all on function public.studio_dupr_profile(text) from public,anon,authenticated;
grant execute on function public.studio_dupr_profile(text) to anon,authenticated;

create function public.studio_profile_claim_preview(p_profile uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.club_players; club text; me uuid:=(select auth.uid());
begin
 if me is null then return jsonb_build_object('error','Sign in with the email on your existing tournament entry to claim this profile.'); end if;
 if not exists(select 1 from public.player_studio_profiles where id=p_profile) then
  select studio_profile_id into p_profile from public.club_players where id=p_profile and not sample;
 end if;
 select * into p from public.club_players where id=public.studio_profile_anchor(p_profile);
 if p.id is null then return jsonb_build_object('error','This profile is unavailable.'); end if;
 if exists(select 1 from public.club_players where studio_profile_id=p_profile and user_id=me) then
  return jsonb_build_object('error','This Player Studio is already linked to your account.','mine',true);
 end if;
 if exists(select 1 from public.club_players where studio_profile_id=p_profile and user_id is not null) then
  return jsonb_build_object('error','This Player Studio has already been claimed. If it is yours, sign in to that account or contact the organiser.');
 end if;
 if not public.studio_may_claim(p.id) then
  return jsonb_build_object('error','Use the email on your existing tournament entry, or ask its organiser for your private claim link. A DUPR ID alone cannot verify ownership.');
 end if;
 select name into club from public.clubs where id=p.club_id;
 return jsonb_build_object('player_id',p.id,'name',p.name,'club',club)||public.studio_match_summary(p.id);
end $$;
revoke all on function public.studio_profile_claim_preview(uuid) from public,anon,authenticated;
grant execute on function public.studio_profile_claim_preview(uuid) to authenticated;

-- Preserve the existing email/token checks and additionally serialize claims on the global identity.
alter function public.studio_claim(text,uuid,boolean) rename to studio_claim_roster;
revoke all on function public.studio_claim_roster(text,uuid,boolean) from public,anon,authenticated;
create function public.studio_claim(p_token text,p_player uuid,p_use_in_stats boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target public.club_players; anchor uuid; result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
 if nullif(btrim(p_token),'') is not null then
  select p.* into target from public.player_claim_links l join public.club_players p on p.id=l.player_id where l.token=btrim(p_token);
 else select * into target from public.club_players where id=p_player; end if;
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
revoke all on function public.studio_claim(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.studio_claim(text,uuid,boolean) to authenticated;

create or replace function public.studio_my_players() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'profile_id',p.studio_profile_id,'name',p.name,'club',c.name,
  'claimed_at',p.claimed_at,'dupr_singles',p.dupr_singles,'dupr_doubles',p.dupr_doubles,
  'roster_ids',(select jsonb_agg(x.id) from public.club_players x where x.studio_profile_id=p.studio_profile_id)) order by p.claimed_at desc nulls last),'[]')
 from public.club_players p join public.clubs c on c.id=p.club_id
 where p.user_id=(select auth.uid()) and p.claimed_at is not null
$$;

-- Public identity projection: only public, approved event data; all match modes, including final-score-only results.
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
  where r.studio_profile_id=profile and not r.sample and t.is_public and t.approval='approved' and t.cancelled_at is null
   and m.status='done' and m.winner is not null and cardinality(m.side_a)>0 and cardinality(m.side_b)>0 and jsonb_array_length(m.games)>0
  order by m.id,r.id
 ) h;
 select coalesce(jsonb_agg(to_jsonb(e)),'[]') into active_events from (
  select t.public_slug as slug,jsonb_agg(distinct m.id) as match_ids from public.club_players r
   join public.club_matches m on r.id=any(m.side_a||m.side_b) join public.tournaments t on t.id=m.tournament_id
   where r.studio_profile_id=profile and not r.sample and t.is_public and t.approval='approved' and t.cancelled_at is null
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
revoke all on function public.rallyq_public_player(uuid) from public,anon,authenticated;
grant execute on function public.rallyq_public_player(uuid) to anon,authenticated;

-- An owned profile may collect only its public results from other clubs; private-club results still need their own claim.
alter function public.studio_official_history() rename to studio_claimed_roster_history;
revoke all on function public.studio_claimed_roster_history() from public,anon,authenticated;
create function public.studio_official_history() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(row order by row->>'played_on' desc,row->>'id'),'[]') from (
  select distinct on(row->>'id') row from (
   select value as row from jsonb_array_elements(public.studio_claimed_roster_history())
   union all
   select h.value as row from (select distinct studio_profile_id from public.club_players
     where user_id=(select auth.uid()) and claimed_at is not null and studio_profile_id is not null) mine
    cross join lateral jsonb_array_elements(coalesce(public.rallyq_public_player(mine.studio_profile_id)->'official','[]')) h
  ) history order by row->>'id'
 ) deduplicated
$$;
revoke all on function public.studio_official_history() from public,anon,authenticated;
grant execute on function public.studio_official_history() to authenticated;

create function public.studio_registration_distinct_dupr() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from jsonb_array_elements(new.players) p
  where nullif(upper(btrim(p->>'duprId')),'') is not null group by upper(btrim(p->>'duprId')) having count(*)>1) then
  raise exception 'Each player in this entry needs their own DUPR ID.';
 end if;
 return new;
end $$;
revoke all on function public.studio_registration_distinct_dupr() from public,anon,authenticated;
create trigger registrations_distinct_dupr before insert or update of players on public.registrations for each row execute function public.studio_registration_distinct_dupr();
