-- Platform-admin repair controls. No function transfers an identity to another
-- account, merges competing identities, changes a match or reads a private diary.
create function studio_private.admin_profiles(p_query text,p_limit integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can manage player identities'; end if;
 return coalesce((select jsonb_agg(item order by item->>'name') from (
  select jsonb_build_object('profile_id',s.id,'name',s.display_name,'dupr_id',s.dupr_id,
   'anchor_roster_id',public.studio_profile_anchor(s.id),'public',public.studio_profile_visible(s.id),
   'claimed',exists(select 1 from public.club_players p where p.studio_profile_id=s.id and p.user_id is not null),
   'owner_count',(select count(distinct p.user_id) from public.club_players p where p.studio_profile_id=s.id),
   'email',(select x.email from public.club_player_emails x where x.player_id=public.studio_profile_anchor(s.id)),
   'has_email',exists(select 1 from public.club_player_emails x where x.player_id=public.studio_profile_anchor(s.id)),
   'clubs',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.clubs c where not c.is_test and exists(select 1 from public.club_players p where p.studio_profile_id=s.id and p.club_id=c.id and not p.sample)),'[]'::jsonb),
   'roster_ids',(select jsonb_agg(p.id order by p.created_at,p.id) from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=s.id and not p.sample and not c.is_test)) item
  from public.player_studio_profiles s
  where exists(select 1 from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=s.id and not p.sample and not c.is_test)
   and (nullif(btrim(p_query),'') is null or position(lower(left(btrim(p_query),80)) in lower(s.display_name))>0 or s.dupr_id=upper(btrim(p_query)))
  order by s.display_name,s.id limit least(greatest(coalesce(p_limit,40),1),100)
 ) profiles),'[]'::jsonb);
end $$;
revoke all on function studio_private.admin_profiles(text,integer) from public,anon,authenticated;
grant execute on function studio_private.admin_profiles(text,integer) to authenticated;
create function public.studio_admin_profiles(p_query text default '',p_limit integer default 40) returns jsonb
language sql stable security invoker set search_path='' as $$select studio_private.admin_profiles(p_query,p_limit)$$;
revoke all on function public.studio_admin_profiles(text,integer) from public,anon,authenticated;
grant execute on function public.studio_admin_profiles(text,integer) to authenticated;

-- A corrected canonical ID can be mirrored onto its own existing roster rows.
-- Only the admin routine below can change that protected canonical record.
-- Ordinary roster edits still cannot replace a claimed player's identity.
create or replace function public.studio_link_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare profile uuid; key text; owner uuid; previous uuid;
begin
 if new.sample then new.studio_profile_id:=null; return new; end if;
 key:=nullif(upper(btrim(new.dupr_id)),'');new.dupr_id:=key;
 if tg_op='UPDATE' then
  previous:=old.studio_profile_id;
  if old.user_id is not null and key is distinct from nullif(upper(btrim(old.dupr_id)),'')
   and not exists(select 1 from public.player_studio_profiles s where s.id=previous and s.dupr_id is not distinct from key) then
   raise exception 'This player is already claimed. Ask RallyQ to verify a DUPR ID correction.';
  end if;
  if previous is not null and (key is not distinct from nullif(upper(btrim(old.dupr_id)),'' )
   or exists(select 1 from public.player_studio_profiles s where s.id=previous and s.dupr_id is not distinct from key)) then profile:=previous;end if;
 end if;
 if profile is null and key is not null then
  insert into public.player_studio_profiles(dupr_id,display_name) values(key,new.name)
   on conflict(dupr_id) do update set dupr_id=excluded.dupr_id returning id into profile;
 end if;
 if profile is null then insert into public.player_studio_profiles(display_name) values(new.name) returning id into profile;end if;
 perform 1 from public.player_studio_profiles where id=profile for update;
 select user_id into owner from public.club_players where studio_profile_id=profile and id<>new.id and user_id is not null limit 1;
 if new.user_id is not null and owner is not null and owner<>new.user_id then raise exception 'This DUPR ID already has a claimed Player Studio. Open the existing profile or contact the organiser.';end if;
 new.studio_profile_id:=profile;return new;
end $$;
revoke all on function public.studio_link_identity() from public,anon,authenticated;

create function studio_private.admin_correct_identity(p_profile uuid,p_name text,p_dupr text,p_email text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.player_studio_profiles; anchor uuid; key text:=upper(btrim(coalesce(p_dupr,'')));
 person text:=regexp_replace(btrim(coalesce(p_name,'')),'[[:space:]]+',' ','g');mail text;old_email text;reason text:=btrim(coalesce(p_reason,''));
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can manage player identities';end if;
 if char_length(reason) not between 8 and 300 then raise exception 'Give a correction reason of 8 to 300 characters';end if;
 if char_length(person) not between 1 and 60 then raise exception 'Enter the recorded player name (1 to 60 characters)';end if;
 if key !~ '^[A-Z0-9-]{3,20}$' then raise exception 'Enter a valid DUPR ID (3 to 20 letters, numbers or hyphens)';end if;
 select * into s from public.player_studio_profiles where id=p_profile for update;
 if s.id is null or not exists(select 1 from public.club_players p join public.clubs c on c.id=p.club_id where p.studio_profile_id=s.id and not p.sample and not c.is_test) then raise exception 'Player profile not found';end if;
 if exists(select 1 from public.player_studio_profiles where dupr_id=key and id<>s.id) then raise exception 'That DUPR ID already belongs to another profile. Review the two identities; no profiles were merged.';end if;
 anchor:=public.studio_profile_anchor(s.id);
 if p_email is not null and anchor is null then raise exception 'Original verification record is unavailable. Review the original roster before changing its email.';end if;
 select email into old_email from public.club_player_emails where player_id=anchor;
 mail:=case when p_email is null then old_email else public.clean_email(p_email) end;
 perform 1 from public.club_players where studio_profile_id=s.id order by id for update;
 update public.player_studio_profiles set display_name=person,dupr_id=key where id=s.id;
 update public.club_players set name=person,dupr_id=key where studio_profile_id=s.id;
 if p_email is not null then
  if mail is null then delete from public.club_player_emails where player_id=anchor;
  else insert into public.club_player_emails(player_id,club_id,email) select id,club_id,mail from public.club_players where id=anchor
   on conflict(player_id) do update set email=excluded.email,updated_at=now();end if;
 end if;
 update public.player_claim_links set expires_at=least(expires_at,now()) where used_at is null and player_id in(select id from public.club_players where studio_profile_id=s.id);
 insert into public.platform_audit(action,club_id,detail) values('studio_identity_corrected',(select club_id from public.club_players where id=anchor),
  format('Profile %s; DUPR %s -> %s; name changed %s; email changed %s; reason: %s',s.id,coalesce(s.dupr_id,'missing'),key,s.display_name is distinct from person,old_email is distinct from mail,reason));
 return jsonb_build_object('ok',true,'profile_id',s.id);
end $$;
revoke all on function studio_private.admin_correct_identity(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function studio_private.admin_correct_identity(uuid,text,text,text,text) to authenticated;
create function public.studio_admin_correct_identity(p_profile uuid,p_name text,p_dupr text,p_email text,p_reason text) returns jsonb
language sql security invoker set search_path='' as $$select studio_private.admin_correct_identity(p_profile,p_name,p_dupr,p_email,p_reason)$$;
revoke all on function public.studio_admin_correct_identity(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.studio_admin_correct_identity(uuid,text,text,text,text) to authenticated;

create function studio_private.admin_unclaim(p_profile uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.player_studio_profiles;reason text:=btrim(coalesce(p_reason,''));changed integer;
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can manage player identities';end if;
 if char_length(reason) not between 8 and 300 then raise exception 'Give an undo reason of 8 to 300 characters';end if;
 select * into s from public.player_studio_profiles where id=p_profile for update;
 if s.id is null then raise exception 'Player profile not found';end if;
 perform 1 from public.club_players where studio_profile_id=s.id order by id for update;
 update public.club_players set user_id=null,claimed_at=null where studio_profile_id=s.id and claimed_at is not null;
 get diagnostics changed=row_count;
 if exists(select 1 from public.club_players where studio_profile_id=s.id and user_id is not null) then raise exception 'This identity also has a club-account link. Review that membership before undoing the player claim.';end if;
 if changed=0 then raise exception 'This profile has no Player Studio claim to undo';end if;
 update public.player_claim_links set expires_at=least(expires_at,now()) where used_at is null and player_id in(select id from public.club_players where studio_profile_id=s.id);
 insert into public.platform_audit(action,club_id,detail) values('studio_claim_undone',(select club_id from public.club_players where id=public.studio_profile_anchor(s.id)),format('Profile %s; rosters unlinked %s; reason: %s',s.id,changed,reason));
 return jsonb_build_object('ok',true,'profile_id',s.id);
end $$;
revoke all on function studio_private.admin_unclaim(uuid,text) from public,anon,authenticated;
grant execute on function studio_private.admin_unclaim(uuid,text) to authenticated;
create function public.studio_admin_unclaim(p_profile uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select studio_private.admin_unclaim(p_profile,p_reason)$$;
revoke all on function public.studio_admin_unclaim(uuid,text) from public,anon,authenticated;
grant execute on function public.studio_admin_unclaim(uuid,text) to authenticated;

create function studio_private.admin_claim_link(p_profile uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.player_studio_profiles;anchor uuid;target public.club_players;tok text;expiry timestamptz;reason text:=btrim(coalesce(p_reason,''));
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can manage player identities';end if;
 if char_length(reason) not between 8 and 300 then raise exception 'Give a verification reason of 8 to 300 characters';end if;
 select * into s from public.player_studio_profiles where id=p_profile for update;
 if s.id is null or s.dupr_id is null then raise exception 'Add and verify the profile’s DUPR ID before sharing a claim link';end if;
 if exists(select 1 from public.club_players where studio_profile_id=s.id and user_id is not null) then return jsonb_build_object('claimed',true);end if;
 anchor:=public.studio_profile_anchor(s.id);
 select * into target from public.club_players where id=anchor and not sample;
 if target.id is null then raise exception 'Original verification record is unavailable. Review the original roster before issuing a claim link.';end if;
 update public.player_claim_links set expires_at=least(expires_at,now()) where used_at is null and player_id in(select id from public.club_players where studio_profile_id=s.id);
 insert into public.player_claim_links(player_id,club_id,created_by,expires_at) values(target.id,target.club_id,(select auth.uid()),now()+interval '7 days') returning token,expires_at into tok,expiry;
 insert into public.platform_audit(action,club_id,detail) values('studio_claim_link_issued',target.club_id,format('Profile %s; expires %s; reason: %s',s.id,expiry,reason));
 return jsonb_build_object('claimed',false,'token',tok,'expires_at',expiry);
end $$;
revoke all on function studio_private.admin_claim_link(uuid,text) from public,anon,authenticated;
grant execute on function studio_private.admin_claim_link(uuid,text) to authenticated;
create function public.studio_admin_claim_link(p_profile uuid,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select studio_private.admin_claim_link(p_profile,p_reason)$$;
revoke all on function public.studio_admin_claim_link(uuid,text) from public,anon,authenticated;
grant execute on function public.studio_admin_claim_link(uuid,text) to authenticated;
