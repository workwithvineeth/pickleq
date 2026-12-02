begin;
insert into auth.users(id,email) values
 ('97000000-0000-4000-8000-000000000001','accepted-owner@example.test'),
 ('97000000-0000-4000-8000-000000000002','accepted-person@example.test');
insert into public.clubs(id,name) values
 ('97000000-0000-4000-8000-000000000010','Accepted Sample Club'),
 ('97000000-0000-4000-8000-000000000011','Original Sample Club');
insert into public.club_players(id,club_id,name,dupr_id) values
 ('97000000-0000-4000-8000-000000000020','97000000-0000-4000-8000-000000000011','Original Sample','ACCEPT-A');
insert into public.club_player_emails(player_id,club_id,email) values
 ('97000000-0000-4000-8000-000000000020','97000000-0000-4000-8000-000000000011','accepted-owner@example.test');
insert into public.tournaments(id,club_id,name,start_date,entry_mode) values
 ('97000000-0000-4000-8000-000000000030','97000000-0000-4000-8000-000000000010','Accepted Sample Cup',current_date,'registration');
insert into public.divisions(id,club_id,tournament_id,name,kind,format,pools,advance) values
 ('97000000-0000-4000-8000-000000000040','97000000-0000-4000-8000-000000000010','97000000-0000-4000-8000-000000000030','Open doubles','doubles','{"pool":{"pointsTo":11}}',1,0);
insert into public.registrations(id,club_id,tournament_id,division_id,source,user_id,status,players) values
 ('97000000-0000-4000-8000-000000000050','97000000-0000-4000-8000-000000000010','97000000-0000-4000-8000-000000000030','97000000-0000-4000-8000-000000000040','offline','97000000-0000-4000-8000-000000000001','pending',
 '[{"name":"Original Sample Alias","phone":"","gender":"m","age":25,"duprId":"accept-a","email":"accepted-person@example.test"},{"name":"New Accepted Sample","phone":"","gender":"f","age":25,"duprId":"ACCEPT-B","email":"accepted-person@example.test"}]');
do $$begin
 if exists(select 1 from public.club_players where club_id='97000000-0000-4000-8000-000000000010') then raise exception 'FAIL: pending entry created roster';end if;
end $$;
update public.registrations set status='accepted' where id='97000000-0000-4000-8000-000000000050';
do $$declare ids uuid[];original_profile uuid;begin
 select studio_player_ids into ids from public.registrations where id='97000000-0000-4000-8000-000000000050';
 if cardinality(ids)<>2 or ids[1]=ids[2] then raise exception 'FAIL: accepted people did not get distinct roster identities';end if;
 select studio_profile_id into original_profile from public.club_players where id='97000000-0000-4000-8000-000000000020';
 if(select studio_profile_id from public.club_players where id=ids[1])<>original_profile then raise exception 'FAIL: accepted DUPR duplicated original canonical profile';end if;
 if exists(select 1 from public.club_players where id=any(ids) and user_id is not null) then raise exception 'FAIL: registration assigned account ownership';end if;
 if exists(select 1 from public.entries where club_id='97000000-0000-4000-8000-000000000010') or exists(select 1 from public.club_matches where club_id='97000000-0000-4000-8000-000000000010') then raise exception 'FAIL: identity association made a draw';end if;
end $$;
update public.registrations set payment='paid',studio_player_ids=array['97000000-0000-4000-8000-000000000020'::uuid] where id='97000000-0000-4000-8000-000000000050';
do $$begin
 if(select count(*) from public.club_players where club_id='97000000-0000-4000-8000-000000000010')<>2 then raise exception 'FAIL: accepted update duplicated people';end if;
 if(select cardinality(studio_player_ids) from public.registrations where id='97000000-0000-4000-8000-000000000050')<>2 then raise exception 'FAIL: client replaced accepted identity associations';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"97000000-0000-4000-8000-000000000001","email":"accepted-owner@example.test","role":"authenticated"}',true);
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_dupr_profile('ACCEPT-B');
 if(p->>'mine')::boolean or(p->>'can_claim')::boolean then raise exception 'FAIL: registration owner can claim their partner';end if;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"97000000-0000-4000-8000-000000000002","email":"accepted-person@example.test","role":"authenticated"}',true);
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_dupr_profile('ACCEPT-A');
 if(p->>'can_claim')::boolean then raise exception 'FAIL: new entry email can hijack existing DUPR';end if;
 p:=public.studio_dupr_profile('ACCEPT-B');
 if not(p->>'can_claim')::boolean then raise exception 'FAIL: original per-person verified email cannot claim accepted identity';end if;
 if public.studio_profile_claim_preview((p->>'profile_id')::uuid)?'error' then raise exception 'FAIL: accepted per-person claim unavailable';end if;
 if public.rallyq_public_player((p->>'profile_id')::uuid) is not null then raise exception 'FAIL: undrawn private entry published as results';end if;
end $$;
reset role;
select 'Accepted registration Studio association PASS';
rollback;
