-- A public profile identifies a record. Entered name/DUPR confirmation supplements,
-- and never replaces, the original registration/email or private-link ownership proof.
create schema if not exists studio_private;
revoke all on schema studio_private from public, anon, authenticated;
grant usage on schema studio_private to anon, authenticated;

alter function public.studio_claim(text,uuid,boolean) rename to claim_owner_verified;
alter function public.claim_owner_verified(text,uuid,boolean) set schema studio_private;
revoke all on function studio_private.claim_owner_verified(text,uuid,boolean) from public,anon,authenticated;
revoke all on function public.studio_claim_roster(text,uuid,boolean) from public,anon,authenticated;

create function studio_private.claim_identity_checked(p_token text,p_player uuid,p_use_in_stats boolean,p_dupr text,p_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.club_players; identity public.player_studio_profiles; anchor uuid;
 key text:=upper(btrim(coalesce(p_dupr,''))); person text:=lower(regexp_replace(btrim(coalesce(p_name,'')),'[[:space:]]+',' ','g'));
begin
 if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
 if nullif(btrim(p_token),'') is not null then
  select p.* into target from public.player_claim_links l join public.club_players p on p.id=l.player_id where l.token=btrim(p_token);
  if target.id is null then raise exception 'This claim link isn’t valid any more. Ask the organiser or RallyQ admin for a new one.'; end if;
 else
  select * into target from public.club_players where id=p_player;
  if target.id is null then raise exception 'This player profile is unavailable. Ask the organiser or RallyQ admin.'; end if;
 end if;
 if target.sample or exists(select 1 from public.clubs where id=target.club_id and is_test) then raise exception 'Test-club results cannot be claimed as a player profile.'; end if;
 select * into identity from public.player_studio_profiles where id=target.studio_profile_id for update;
 if identity.id is null then raise exception 'This player profile is unavailable. Ask the organiser or RallyQ admin.'; end if;
 anchor:=public.studio_profile_anchor(identity.id);
 if nullif(btrim(p_token),'') is null and anchor is null then raise exception 'Original profile verification is unavailable. Ask the organiser or RallyQ admin for a private claim link.'; end if;
 if exists(select 1 from public.club_players where studio_profile_id=identity.id and user_id is not null and user_id<>(select auth.uid())) then
  raise exception 'This Player Studio has already been claimed. Sign in to the linked account or contact the organiser or RallyQ admin.';
 end if;
 if identity.dupr_id is null then raise exception 'This profile needs its DUPR ID added by the organiser or RallyQ admin before claiming.'; end if;
 if key !~ '^[A-Z0-9-]{3,20}$' then raise exception 'Enter your DUPR ID to confirm this profile.'; end if;
 if key<>identity.dupr_id then raise exception 'DUPR ID does not match this profile. Ask the organiser or RallyQ admin to correct the record.'; end if;
 if person='' or char_length(person)>60 then raise exception 'Enter your name as recorded on this player profile.'; end if;
 if person<>lower(regexp_replace(btrim(identity.display_name),'[[:space:]]+',' ','g'))
  and person<>lower(regexp_replace(btrim(target.name),'[[:space:]]+',' ','g')) then
  raise exception 'Name does not match this profile. Ask the organiser or RallyQ admin to correct the record.';
 end if;
 -- This private routine retains the immutable original roster proof and the
 -- expiring, single-use token check; knowing a name and DUPR cannot claim.
 return studio_private.claim_owner_verified(p_token,p_player,p_use_in_stats);
end $$;
revoke all on function studio_private.claim_identity_checked(text,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function studio_private.claim_identity_checked(text,uuid,boolean,text,text) to authenticated;

create function public.studio_claim(p_token text,p_player uuid,p_use_in_stats boolean,p_dupr text,p_name text)
returns jsonb language sql security invoker set search_path='' as $$
 select studio_private.claim_identity_checked(p_token,p_player,p_use_in_stats,p_dupr,p_name)
$$;
revoke all on function public.studio_claim(text,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.studio_claim(text,uuid,boolean,text,text) to authenticated;

-- Keep every existing publication predicate and payload field. Participant IDs
-- follow the identical roster lookup/order as names and DUPR ratings; no contact,
-- account, ownership, claim-token or private-Studio fields are added.
alter function public.public_tournament(text) rename to tournament_without_profile_links;
alter function public.tournament_without_profile_links(text) set schema studio_private;
revoke all on function studio_private.tournament_without_profile_links(text) from public,anon,authenticated;
create function studio_private.tournament_with_profile_links(p_slug text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; participants jsonb;
begin
 result:=studio_private.tournament_without_profile_links(p_slug);
 if result is null then return null; end if;
 select coalesce(jsonb_agg(item || jsonb_build_object('player_ids',coalesce((
  select jsonb_agg(p.id order by array_position(e.player_ids,p.id))
  from public.entries e join public.club_players p on p.id=any(e.player_ids)
  where e.id=(item->>'id')::uuid),'[]'::jsonb)) order by ordinal),'[]'::jsonb)
 into participants from jsonb_array_elements(result->'entries') with ordinality as items(item,ordinal);
 return jsonb_set(result,'{entries}',participants);
end $$;
revoke all on function studio_private.tournament_with_profile_links(text) from public,anon,authenticated;
grant execute on function studio_private.tournament_with_profile_links(text) to anon,authenticated;
create function public.public_tournament(slug text) returns jsonb language sql stable security invoker set search_path='' as $$
 select studio_private.tournament_with_profile_links(slug)
$$;
revoke all on function public.public_tournament(text) from public,anon,authenticated;
grant execute on function public.public_tournament(text) to anon,authenticated;
