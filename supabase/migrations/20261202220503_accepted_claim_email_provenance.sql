-- Canonical provenance is an immutable first roster, not a timestamp/UUID sort that a later entry can win.
alter table public.player_studio_profiles add column anchor_roster_id uuid references public.club_players(id) on delete set null,
 add column anchor_initialized boolean not null default false;
create index player_studio_profiles_anchor_idx on public.player_studio_profiles(anchor_roster_id);
update public.player_studio_profiles s set anchor_roster_id=(select p.id from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=s.id and not p.sample and not c.is_test order by (p.user_id is not null) desc,p.created_at,p.id limit 1);
update public.player_studio_profiles set anchor_initialized=true where anchor_roster_id is not null;
create or replace function public.studio_profile_anchor(p_profile uuid) returns uuid language sql stable security definer set search_path='' as $$
 select p.id from public.player_studio_profiles s join public.club_players p on p.id=s.anchor_roster_id join public.clubs c on c.id=p.club_id
 where s.id=p_profile and p.studio_profile_id=s.id and not p.sample and not c.is_test
$$;
create function public.studio_set_original_roster() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.sample and not exists(select 1 from public.clubs where id=new.club_id and is_test) then
  -- studio_link_identity already holds this profile's row lock before the roster insert/update.
  -- Only the first eligible roster can initialize provenance, even when transactions race on one DUPR.
  update public.player_studio_profiles s set anchor_roster_id=new.id,anchor_initialized=true where s.id=new.studio_profile_id and not s.anchor_initialized;
 end if;return new;
end $$;
revoke all on function public.studio_set_original_roster() from public,anon,authenticated;
create trigger studio_original_roster after insert or update of studio_profile_id on public.club_players for each row execute function public.studio_set_original_roster();

create or replace function public.studio_accepted_registration_players() returns trigger language plpgsql security definer set search_path='' as $$
declare ids uuid[]:='{}'; person jsonb; pid uuid; key text; i integer:=0; kind text; fresh boolean; mail text; canonical_existed boolean;
begin
 if new.status<>'accepted' or exists(select 1 from public.clubs where id=new.club_id and is_test) then
  new.studio_player_ids:=case when tg_op='UPDATE' then old.studio_player_ids else null end;return new;
 end if;
 if new.entry_id is not null then
  select player_ids into new.studio_player_ids from public.entries where id=new.entry_id and club_id=new.club_id;
  return new;
 end if;
 select d.kind into kind from public.divisions d where d.id=new.division_id;
 for person in select value from jsonb_array_elements(new.players) loop
  i:=i+1;pid:=null;fresh:=false;key:=nullif(upper(btrim(person->>'duprId')),'');
  canonical_existed:=key is not null and exists(select 1 from public.player_studio_profiles where dupr_id=key);
  if tg_op='UPDATE' and old.studio_player_ids[i] is not null and
   (key is not distinct from nullif(upper(btrim(old.players->(i-1)->>'duprId')),'') and
    (key is not null or (person->>'name'=old.players->(i-1)->>'name' and coalesce(person->>'phone','')=coalesce(old.players->(i-1)->>'phone','')))) then
   select id into pid from public.club_players where id=old.studio_player_ids[i] and club_id=new.club_id and not sample;
  end if;
  if pid is null and key is not null then
   select id into pid from public.club_players where club_id=new.club_id and not sample and upper(btrim(dupr_id))=key order by created_at,id limit 1;
  end if;
  if pid is null then
   insert into public.club_players(club_id,name,dupr_id,dupr_singles,dupr_doubles)
    values(new.club_id,btrim(person->>'name'),key,case when kind='singles' then nullif(person->>'dupr','')::numeric end,case when kind='doubles' then nullif(person->>'dupr','')::numeric end) returning id into pid;
   fresh:=true;
  end if;
  -- A later entry cannot replace the email on an existing identity. No ownership comes from registration.user_id.
  if fresh and not canonical_existed and exists(select 1 from public.club_players p where p.id=pid and public.studio_profile_anchor(p.studio_profile_id)=pid) then
   mail:=public.clean_email(person->>'email');
   if mail is not null then insert into public.club_player_emails(player_id,club_id,email) values(pid,new.club_id,mail);end if;
  end if;
  ids:=array_append(ids,pid);
 end loop;
 new.studio_player_ids:=ids;return new;
end $$;

create or replace function public.studio_dupr_profile(p_dupr text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.player_studio_profiles; anchor uuid; visible boolean; mine boolean; claimed boolean;
begin
 if upper(btrim(p_dupr)) !~ '^[A-Z0-9-]{3,20}$' then return null; end if;
 select * into s from public.player_studio_profiles where dupr_id=upper(btrim(p_dupr));
 if s.id is null or not exists(select 1 from public.club_players where studio_profile_id=s.id) then return null; end if;
 anchor:=public.studio_profile_anchor(s.id); if not exists(select 1 from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=s.id and not p.sample and not c.is_test) then return null; end if; visible:=public.studio_profile_visible(s.id);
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
  if nullif(btrim(p_token),'') is null and anchor is null then raise exception 'Original profile verification is unavailable. Ask the organiser for a private claim link.'; end if;
  if nullif(btrim(p_token),'') is null and anchor<>target.id and not public.studio_may_claim(anchor) then
   raise exception 'This DUPR ID already has a Player Studio. Claim the existing profile with its original entry email or organiser claim link.';
  end if;
 end if;
 result:=public.studio_claim_roster(p_token,p_player,p_use_in_stats);
 return result;
end $$;
