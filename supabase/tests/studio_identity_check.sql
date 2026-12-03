-- Local/CI only. Ownership, cross-club identity, public projection and duplicate-ID races are enforced in Postgres.
begin;
insert into auth.users(id,email) values('95000000-0000-4000-8000-000000000001','studio-owner@example.test'),('95000000-0000-4000-8000-000000000002','studio-stranger@example.test');
insert into public.clubs(id,name,city) values('95000000-0000-4000-8000-000000000010','Identity Sample Club','Hyderabad'),('95000000-0000-4000-8000-000000000011','Second Sample Club','Hyderabad');
insert into public.club_players(id,club_id,name,dupr_id) values
 ('95000000-0000-4000-8000-000000000020','95000000-0000-4000-8000-000000000010','Identity Sample','  dup951  '),
 ('95000000-0000-4000-8000-000000000021','95000000-0000-4000-8000-000000000011','Identity Sample Alias','DUP951'),
 ('95000000-0000-4000-8000-000000000022','95000000-0000-4000-8000-000000000010','Opponent Sample',null);
insert into public.club_player_emails(player_id,club_id,email) values
 ('95000000-0000-4000-8000-000000000020','95000000-0000-4000-8000-000000000010','studio-owner@example.test'),
 ('95000000-0000-4000-8000-000000000021','95000000-0000-4000-8000-000000000011','studio-stranger@example.test');
insert into public.tournaments(id,club_id,name,start_date,is_public,approval,status) values
 ('95000000-0000-4000-8000-000000000030','95000000-0000-4000-8000-000000000010','Identity Sample Cup',current_date,true,'approved','done');
insert into public.club_matches(club_id,tournament_id,stage,side_a,side_b,format,games,status,winner,played_on) values
 ('95000000-0000-4000-8000-000000000010','95000000-0000-4000-8000-000000000030','pool',array['95000000-0000-4000-8000-000000000020'::uuid],array['95000000-0000-4000-8000-000000000022'::uuid],'{"pointsTo":11}', '[{"a":11,"b":7}]','done','A',current_date);
do $$declare a uuid;b uuid;begin
 select studio_profile_id into a from public.club_players where id='95000000-0000-4000-8000-000000000020';
 select studio_profile_id into b from public.club_players where id='95000000-0000-4000-8000-000000000021';
 if a is null or a<>b then raise exception 'FAIL: DUPR variants made duplicate identities';end if;
 if(select count(*) from public.player_studio_profiles where dupr_id='DUP951')<>1 then raise exception 'FAIL: canonical ID is not unique';end if;
 if(select dupr_id from public.club_players where id='95000000-0000-4000-8000-000000000020')<>'DUP951' then raise exception 'FAIL: DUPR normalization';end if;
 begin insert into public.player_studio_profiles(dupr_id,display_name) values('DUP951','Duplicate Sample');raise exception 'FAIL: duplicate ID insert allowed';exception when unique_violation then null;end;
 begin insert into public.registrations(tournament_id,division_id,club_id,source,players)
  values('95000000-0000-4000-8000-000000000030','95000000-0000-4000-8000-000000000099','95000000-0000-4000-8000-000000000010','online','[{"name":"First Sample","duprId":"dup951"},{"name":"Second Sample","duprId":" DUP951 "}]');
  raise exception 'FAIL: same DUPR used for both partners';exception when raise_exception then if SQLERRM like 'FAIL:%' then raise;end if;end;
end $$;
select set_config('request.jwt.claims','{}',true);
set local role anon;
do $$declare p jsonb;begin
 begin perform 1 from public.player_studio_profiles;raise exception 'FAIL: raw identity table is public';exception when insufficient_privilege then null;end;
 p:=public.studio_dupr_profile(' dup951 ');
 if p->>'name'<>'Identity Sample' or (p->>'can_claim')::boolean then raise exception 'FAIL: anonymous identity or claim projection';end if;
 if jsonb_array_length(public.studio_search_profiles('DUP951',24))<>1 then raise exception 'FAIL: directory duplicates a player';end if;
 if public.studio_search_profiles('DUP951',24)::text like '%example.test%' then raise exception 'FAIL: directory exposes email';end if;
 if jsonb_array_length(public.rallyq_public_player((p->>'profile_id')::uuid)->'official')<>1 then raise exception 'FAIL: canonical profile has no confirmed final-score result';end if;
 if public.rallyq_public_player((p->>'profile_id')::uuid)::text like '%Second Sample Club%' then raise exception 'FAIL: profile exposed a private club association';end if;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"95000000-0000-4000-8000-000000000002","email":"studio-stranger@example.test","role":"authenticated"}',true);
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_dupr_profile('DUP951');
 if (p->>'can_claim')::boolean then raise exception 'FAIL: a later entry email can claim an existing identity';end if;
 if not(public.studio_profile_claim_preview((p->>'profile_id')::uuid)?'error') then raise exception 'FAIL: DUPR lookup grants ownership';end if;
 begin perform public.studio_claim(null,'95000000-0000-4000-8000-000000000021',true,'DUP951','Identity Sample Alias');raise exception 'FAIL: duplicate entry hijacked existing profile';exception when raise_exception then if SQLERRM like 'FAIL:%' then raise;end if;end;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"95000000-0000-4000-8000-000000000001","email":"studio-owner@example.test","role":"authenticated"}',true);
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_dupr_profile('DUP951');
 if not (p->>'can_claim')::boolean then raise exception 'FAIL: verified existing entry cannot claim';end if;
 if public.studio_profile_claim_preview((p->>'profile_id')::uuid)?'error' then raise exception 'FAIL: verified claim preview';end if;
 perform public.studio_claim(null,'95000000-0000-4000-8000-000000000020',true,'DUP951','Identity Sample');
 if not(public.studio_dupr_profile('DUP951')->>'mine')::boolean then raise exception 'FAIL: claim not linked';end if;
 if(select count(*) from jsonb_array_elements(public.studio_official_history()) h where h->>'tournament_id'='95000000-0000-4000-8000-000000000030')<>1 then raise exception 'FAIL: claimed results missing or duplicated';end if;
end $$;
reset role;
do $$begin
 begin update public.club_players set user_id='95000000-0000-4000-8000-000000000002',claimed_at=now() where id='95000000-0000-4000-8000-000000000021';raise exception 'FAIL: second owner allowed for same DUPR';exception when raise_exception then if SQLERRM like 'FAIL:%' then raise;end if;end;
 begin update public.club_players set dupr_id='OTHER951' where id='95000000-0000-4000-8000-000000000020';raise exception 'FAIL: claimed DUPR changed without verification';exception when raise_exception then if SQLERRM like 'FAIL:%' then raise;end if;end;
end $$;
-- Test fixture rows can exist without sample=true. The platform test-club flag still excludes their identity.
update public.clubs set is_test=true where id='95000000-0000-4000-8000-000000000010';
do $$begin
 if public.studio_dupr_profile('DUP951') is null then
  -- A second non-test roster exists, so lookup may safely refer to that original non-test identity.
  raise exception 'FAIL: non-test alias lost its identity';
 end if;
 if jsonb_array_length(public.studio_search_profiles('DUP951',24))<>0 then raise exception 'FAIL: test event entered the public directory';end if;
 if public.rallyq_public_player('95000000-0000-4000-8000-000000000020') is not null then raise exception 'FAIL: test event made a public profile';end if;
end $$;
update public.clubs set is_test=true where id='95000000-0000-4000-8000-000000000011';
do $$begin
 if public.studio_dupr_profile('DUP951') is not null then raise exception 'FAIL: test-only identity is discoverable';end if;
end $$;
select 'Studio identity, DUPR uniqueness and verified claims PASS';
rollback;
