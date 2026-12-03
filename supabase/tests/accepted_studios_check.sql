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
 if public.studio_profile_anchor(original_profile)<>'97000000-0000-4000-8000-000000000020'::uuid then raise exception 'FAIL: later alias replaced immutable original verifier';end if;
 if exists(select 1 from public.club_player_emails where player_id=ids[1]) then raise exception 'FAIL: cross-club entry added a verifier to existing canonical DUPR';end if;
 if exists(select 1 from public.club_players where id=any(ids) and user_id is not null) then raise exception 'FAIL: registration assigned account ownership';end if;
 if exists(select 1 from public.entries where club_id='97000000-0000-4000-8000-000000000010') or exists(select 1 from public.club_matches where club_id='97000000-0000-4000-8000-000000000010') then raise exception 'FAIL: identity association made a draw';end if;
end $$;
update public.registrations set payment='paid',studio_player_ids=array['97000000-0000-4000-8000-000000000020'::uuid] where id='97000000-0000-4000-8000-000000000050';
do $$begin
 if(select count(*) from public.club_players where club_id='97000000-0000-4000-8000-000000000010')<>2 then raise exception 'FAIL: accepted update duplicated people';end if;
 if(select cardinality(studio_player_ids) from public.registrations where id='97000000-0000-4000-8000-000000000050')<>2 then raise exception 'FAIL: client replaced accepted identity associations';end if;
end $$;
-- Another accepted entry in the same club must reuse B and must not replace B's original email.
insert into public.registrations(id,club_id,tournament_id,division_id,source,status,players) values
 ('97000000-0000-4000-8000-000000000051','97000000-0000-4000-8000-000000000010','97000000-0000-4000-8000-000000000030','97000000-0000-4000-8000-000000000040','offline','accepted',
 '[{"name":"New Accepted Alias","phone":"","gender":"f","age":25,"duprId":"ACCEPT-B","email":"accepted-owner@example.test"},{"name":"Third Accepted Sample","phone":"","gender":"m","age":25,"duprId":"ACCEPT-C"}]');
do $$declare first_id uuid;second_id uuid;begin
 select studio_player_ids[2] into first_id from public.registrations where id='97000000-0000-4000-8000-000000000050';
 select studio_player_ids[1] into second_id from public.registrations where id='97000000-0000-4000-8000-000000000051';
 if first_id<>second_id then raise exception 'FAIL: same-club accepted DUPR duplicated roster';end if;
 if(select email from public.club_player_emails where player_id=first_id)<>'accepted-person@example.test' then raise exception 'FAIL: same-club entry replaced original verifier';end if;
end $$;
-- Simulate the legacy copied email already present before the provenance fix. It must never verify the global identity.
insert into public.club_player_emails(player_id,club_id,email) select studio_player_ids[1],club_id,'accepted-person@example.test' from public.registrations where id='97000000-0000-4000-8000-000000000050';
select set_config('test.accepted_alias',(select studio_player_ids[1]::text from public.registrations where id='97000000-0000-4000-8000-000000000050'),true);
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
 begin perform public.studio_claim(null,current_setting('test.accepted_alias')::uuid,true,'ACCEPT-A','Original Sample Alias');raise exception 'FAIL: later entry email claimed original identity';exception when raise_exception then if SQLERRM like 'FAIL:%' then raise;end if;end;
 p:=public.studio_dupr_profile('ACCEPT-B');
 if not(p->>'can_claim')::boolean then raise exception 'FAIL: original per-person verified email cannot claim accepted identity';end if;
 if public.studio_profile_claim_preview((p->>'profile_id')::uuid)?'error' then raise exception 'FAIL: accepted per-person claim unavailable';end if;
 if public.rallyq_public_player((p->>'profile_id')::uuid) is not null then raise exception 'FAIL: undrawn private entry published as results';end if;
end $$;
reset role;
-- Equal timestamps and a lower later UUID cannot replace the first inserted verifier.
insert into public.club_players(id,club_id,name,dupr_id) values
 ('97000000-0000-4000-8000-000000000099','97000000-0000-4000-8000-000000000010','First In Statement Sample','ACCEPT-D'),
 ('97000000-0000-4000-8000-000000000098','97000000-0000-4000-8000-000000000010','Later Lower UUID Sample','ACCEPT-D');
do $$begin
 if public.studio_profile_anchor((select studio_profile_id from public.club_players where id='97000000-0000-4000-8000-000000000099'))<>'97000000-0000-4000-8000-000000000099'::uuid then raise exception 'FAIL: later UUID replaced original verifier';end if;
end $$;
-- Losing the original verifier does not promote an old copied email or a later alias to ownership.
delete from public.club_players where id='97000000-0000-4000-8000-000000000020';
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_dupr_profile('ACCEPT-A');
 if p is null or(p->>'can_claim')::boolean then raise exception 'FAIL: real alias discovery or missing-anchor claim safety';end if;
 begin perform public.studio_claim(null,current_setting('test.accepted_alias')::uuid,true,'ACCEPT-A','Original Sample Alias');raise exception 'FAIL: missing original anchor allowed email claim';exception when raise_exception then if SQLERRM not like 'Original profile verification is unavailable.%' then raise;end if;end;
end $$;
reset role;
select 'Accepted registration Studio association PASS';
rollback;
