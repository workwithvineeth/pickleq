-- All data is synthetic and rolls back. Names/IDs alone never establish ownership.
begin;
insert into auth.users(id,email) values
 ('99000000-0000-4000-8000-000000000001','claim-admin@example.test'),
 ('99000000-0000-4000-8000-000000000002','claim-owner@example.test'),
 ('99000000-0000-4000-8000-000000000003','claim-stranger@example.test'),
 ('99000000-0000-4000-8000-000000000004','claim-link@example.test');
insert into public.platform_admins(user_id) values('99000000-0000-4000-8000-000000000001');
insert into public.clubs(id,name,city) values
 ('99000000-0000-4000-8000-000000000010','Claim Confirmation Sample','Hyderabad'),
 ('99000000-0000-4000-8000-000000000011','Claim Alias Sample','Hyderabad');
insert into public.club_players(id,club_id,name,dupr_id) values
 ('99000000-0000-4000-8000-000000000020','99000000-0000-4000-8000-000000000010','Claim Sample','CLAIM990'),
 ('99000000-0000-4000-8000-000000000021','99000000-0000-4000-8000-000000000011','Claim Alias','CLAIM990'),
 ('99000000-0000-4000-8000-000000000022','99000000-0000-4000-8000-000000000010','Missing Sample',null),
 ('99000000-0000-4000-8000-000000000023','99000000-0000-4000-8000-000000000010','Link Sample','OTHER990');
insert into public.club_player_emails(player_id,club_id,email) values('99000000-0000-4000-8000-000000000020','99000000-0000-4000-8000-000000000010','claim-owner@example.test');
insert into public.player_claim_links(token,player_id,club_id,expires_at) values
 (repeat('e',64),'99000000-0000-4000-8000-000000000022','99000000-0000-4000-8000-000000000010',now()+interval '1 day'),
 (repeat('f',64),'99000000-0000-4000-8000-000000000023','99000000-0000-4000-8000-000000000010',now()+interval '1 day');
insert into public.tournaments(id,club_id,name,start_date,is_public,approval,status,public_slug) values
 ('99000000-0000-4000-8000-000000000030','99000000-0000-4000-8000-000000000010','Confirmation Sample Cup',current_date,true,'approved','done','claim-check990');
insert into public.divisions(id,club_id,tournament_id,name,kind,format,pools,advance) values
 ('99000000-0000-4000-8000-000000000040','99000000-0000-4000-8000-000000000010','99000000-0000-4000-8000-000000000030','Doubles','doubles','{"pointsTo":11}',1,0);
insert into public.entries(id,club_id,division_id,player_ids) values
 ('99000000-0000-4000-8000-000000000050','99000000-0000-4000-8000-000000000010','99000000-0000-4000-8000-000000000040',array['99000000-0000-4000-8000-000000000023'::uuid,'99000000-0000-4000-8000-000000000020'::uuid]);
create temp table claim_state(k text primary key,v text) on commit drop;
grant all on claim_state to authenticated;
insert into claim_state select 'profile',studio_profile_id::text from public.club_players where id='99000000-0000-4000-8000-000000000020';
create function pg_temp.claim_user(u text,e text) returns void language sql as $$select set_config('request.jwt.claims',json_build_object('sub',u,'email',e,'role','authenticated')::text,true)$$;

set local role anon;
do $$declare j jsonb;begin
 j:=public.public_tournament('claim-check990');
 if j->'entries'->0->'names'<> '["Link Sample","Claim Sample"]'::jsonb or j->'entries'->0->'player_ids'<>'["99000000-0000-4000-8000-000000000023","99000000-0000-4000-8000-000000000020"]'::jsonb then raise exception 'FAIL: public participant IDs do not match partner order';end if;
 if j::text ~ '"(email|phone|token|user_id)"' then raise exception 'FAIL: public payload exposes ownership/contact data';end if;
 if public.public_tournament('not-a-real-event990') is not null then raise exception 'FAIL: unknown event became public';end if;
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'CLAIM990','Claim Sample');raise exception 'FAIL: anonymous claim';exception when insufficient_privilege then null;end;
 begin perform public.studio_admin_profiles('',40);raise exception 'FAIL: anonymous admin directory';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.tournaments set is_public=false where id='99000000-0000-4000-8000-000000000030';
set local role anon;
do $$begin if public.public_tournament('claim-check990') is not null then raise exception 'FAIL: private tournament exposed by profile links';end if;end $$;
reset role;
update public.tournaments set is_public=true where id='99000000-0000-4000-8000-000000000030';

select pg_temp.claim_user('99000000-0000-4000-8000-000000000003','claim-stranger@example.test');
set local role authenticated;
do $$begin
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'CLAIM990','Claim Sample');raise exception 'FAIL: name and DUPR alone granted ownership';exception when others then if sqlerrm not like 'You can only claim yourself%' then raise;end if;end;
 begin perform public.studio_admin_profiles('',40);raise exception 'FAIL: player read admin directory';exception when others then if sqlerrm not like 'Only RallyQ admins%' then raise;end if;end;
 begin perform public.studio_admin_correct_identity((select v::uuid from claim_state where k='profile'),'Intruder','CLAIM990',null,'Unapproved request');raise exception 'FAIL: player edited global identity';exception when others then if sqlerrm not like 'Only RallyQ admins%' then raise;end if;end;
 begin perform studio_private.claim_owner_verified(null,'99000000-0000-4000-8000-000000000020',true);raise exception 'FAIL: legacy claim bypass callable';exception when insufficient_privilege then null;end;
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true);raise exception 'FAIL: 3-argument claim bypass';exception when undefined_function then null;end;
end $$;
reset role;

select pg_temp.claim_user('99000000-0000-4000-8000-000000000002','claim-owner@example.test');
set local role authenticated;
do $$begin
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'','Claim Sample');raise exception 'FAIL: missing DUPR accepted';exception when others then if sqlerrm not like 'Enter your DUPR%' then raise;end if;end;
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'WRONG990','Claim Sample');raise exception 'FAIL: wrong DUPR accepted';exception when others then if sqlerrm not like 'DUPR ID does not match%' then raise;end if;end;
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'CLAIM990','');raise exception 'FAIL: missing name accepted';exception when others then if sqlerrm not like 'Enter your name%' then raise;end if;end;
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',true,'CLAIM990','Another Player');raise exception 'FAIL: wrong name accepted';exception when others then if sqlerrm not like 'Name does not match%' then raise;end if;end;
 perform public.studio_claim(null,'99000000-0000-4000-8000-000000000020',false,' claim990 ',' claim   sample ');
 if not(public.studio_dupr_profile('CLAIM990')->>'mine')::boolean then raise exception 'FAIL: normalized valid identity did not claim';end if;
end $$;
reset role;

select pg_temp.claim_user('99000000-0000-4000-8000-000000000004','claim-link@example.test');
set local role authenticated;
do $$begin
 begin perform public.studio_claim(null,'99000000-0000-4000-8000-000000000021',true,'CLAIM990','Claim Alias');raise exception 'FAIL: second owner claimed canonical identity';exception when others then if sqlerrm not like 'This Player Studio has already been claimed%' then raise;end if;end;
 begin perform public.studio_claim(repeat('e',64),null,true,'MISSING990','Missing Sample');raise exception 'FAIL: missing stored ID claimed with token';exception when others then if sqlerrm not like 'This profile needs its DUPR ID%' then raise;end if;end;
 begin perform public.studio_claim(repeat('f',64),null,true,'OTHER990','Not Link Sample');raise exception 'FAIL: token bypassed name confirmation';exception when others then if sqlerrm not like 'Name does not match%' then raise;end if;end;
 perform public.studio_claim(repeat('f',64),null,true,'OTHER990','Link Sample');
end $$;
reset role;

select pg_temp.claim_user('99000000-0000-4000-8000-000000000001','claim-admin@example.test');
set local role authenticated;
do $$declare j jsonb;pid uuid:=(select v::uuid from claim_state where k='profile');begin
 j:=public.studio_admin_profiles('CLAIM990',40);
 if jsonb_array_length(j)<>1 or (j->0->>'claimed')::boolean is not true or j->0->>'email'<>'claim-owner@example.test' or jsonb_array_length(j->0->'clubs')<>2 then raise exception 'FAIL: admin identity directory incomplete';end if;
 begin perform public.studio_admin_correct_identity(pid,'Corrected Sample','OTHER990',null,'Verified correction request');raise exception 'FAIL: admin correction silently merged identities';exception when others then if sqlerrm not like 'That DUPR ID already belongs%' then raise;end if;end;
 begin perform public.studio_admin_correct_identity(pid,'Corrected Sample','FIX990',null,'x');raise exception 'FAIL: unaudited correction';exception when others then if sqlerrm not like 'Give a correction reason%' then raise;end if;end;
 perform public.studio_admin_correct_identity(pid,'Corrected Sample','FIX990','fixed@example.test',repeat('r',300));
 j:=public.studio_admin_profiles('FIX990',40);
 if j->0->>'profile_id'<>pid::text or not(j->0->>'claimed')::boolean or j->0->>'email'<>'fixed@example.test' then raise exception 'FAIL: correction lost canonical identity, ownership or original email';end if;
 perform public.studio_admin_unclaim(pid,'Verified incorrect account claim');
 insert into claim_state values('expired-link',public.studio_admin_claim_link(pid,'Verified player by original event record')->>'token');
end $$;
reset role;
do $$declare pid uuid:=(select v::uuid from claim_state where k='profile');begin
 if (select anchor_roster_id from public.player_studio_profiles where id=pid)<>'99000000-0000-4000-8000-000000000020'::uuid then raise exception 'FAIL: correction changed immutable verifier';end if;
 if (select count(*) from public.club_players where studio_profile_id=pid and dupr_id='FIX990' and name='Corrected Sample')<>2 then raise exception 'FAIL: correction duplicated or detached aliases';end if;
 if exists(select 1 from public.club_players where studio_profile_id=pid and user_id is not null) then raise exception 'FAIL: admin undo left a hidden owner';end if;
 if not exists(select 1 from public.platform_audit where actor='99000000-0000-4000-8000-000000000001' and action='studio_identity_corrected' and char_length(detail)<=500) then raise exception 'FAIL: correction not audited';end if;
 if exists(select 1 from public.platform_audit where actor='99000000-0000-4000-8000-000000000001' and (detail like '%@example.test%' or detail like '%'||(select v from claim_state where k='expired-link')||'%')) then raise exception 'FAIL: audit exposes email or bearer token';end if;
 update public.player_claim_links set expires_at=now()-interval '1 minute' where token=(select v from claim_state where k='expired-link');
end $$;
select pg_temp.claim_user('99000000-0000-4000-8000-000000000002','claim-owner@example.test');
set local role authenticated;
do $$begin
 begin perform public.studio_claim((select v from claim_state where k='expired-link'),null,true,'FIX990','Corrected Sample');raise exception 'FAIL: expired admin token accepted';exception when others then if sqlerrm not like 'This claim link isn%' then raise;end if;end;
end $$;
reset role;
select pg_temp.claim_user('99000000-0000-4000-8000-000000000001','claim-admin@example.test');
set local role authenticated;
insert into claim_state values('fresh-link',public.studio_admin_claim_link((select v::uuid from claim_state where k='profile'),'Verified player after claim recovery')->>'token');
reset role;
select pg_temp.claim_user('99000000-0000-4000-8000-000000000002','claim-owner@example.test');
set local role authenticated;
do $$begin
 perform public.studio_claim((select v from claim_state where k='fresh-link'),null,true,'FIX990','Corrected Sample');
 if not(public.studio_dupr_profile('FIX990')->>'mine')::boolean then raise exception 'FAIL: valid admin recovery link failed';end if;
end $$;
reset role;
select pg_temp.claim_user('99000000-0000-4000-8000-000000000003','claim-stranger@example.test');
set local role authenticated;
do $$begin
 begin perform public.studio_claim((select v from claim_state where k='fresh-link'),null,true,'FIX990','Corrected Sample');raise exception 'FAIL: single-use token replay';exception when others then if sqlerrm not like 'This Player Studio has already been claimed%' and sqlerrm not like 'This claim link isn%' then raise;end if;end;
end $$;
reset role;
select 'Mandatory claim confirmation, public participant links and admin repair PASS';
rollback;
