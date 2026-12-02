begin;
insert into auth.users(id,email) values
 ('96000000-0000-4000-8000-000000000001','reflection-owner@example.test'),
 ('96000000-0000-4000-8000-000000000002','reflection-stranger@example.test');
insert into public.clubs(id,name) values('96000000-0000-4000-8000-000000000010','Reflection Sample Club');
insert into public.club_players(id,club_id,name,user_id,claimed_at) values
 ('96000000-0000-4000-8000-000000000020','96000000-0000-4000-8000-000000000010','Reflection Sample','96000000-0000-4000-8000-000000000001',now()),
 ('96000000-0000-4000-8000-000000000021','96000000-0000-4000-8000-000000000010','Opponent Sample',null,null);
insert into public.tournaments(id,club_id,name,start_date,is_public,approval,status) values
 ('96000000-0000-4000-8000-000000000030','96000000-0000-4000-8000-000000000010','Reflection Sample Cup',current_date,true,'approved','done');
insert into public.club_matches(id,club_id,tournament_id,stage,side_a,side_b,format,games,status,winner) values
 ('96000000-0000-4000-8000-000000000040','96000000-0000-4000-8000-000000000010','96000000-0000-4000-8000-000000000030','pool',array['96000000-0000-4000-8000-000000000020'::uuid],array['96000000-0000-4000-8000-000000000021'::uuid],'{"pointsTo":11}','[{"a":11,"b":7}]','done','A');
select set_config('request.jwt.claims','{"sub":"96000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
insert into public.player_reflections(owner_id,match_id,note) values('96000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000040','Private reflection sample');
update public.player_reflections set note='Private reflection updated',updated_at='2000-01-01' where match_id='96000000-0000-4000-8000-000000000040';
do $$begin
 if not exists(select 1 from public.player_reflections where note='Private reflection updated' and updated_at>'2000-01-02') then raise exception 'FAIL: own reflection save/timestamp';end if;
 begin update public.player_reflections set note=repeat('x',1201);raise exception 'FAIL: oversized reflection';exception when check_violation then null;end;
 begin insert into public.player_reflections(owner_id,match_id,note) values('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000040','Wrong owner');raise exception 'FAIL: wrote another owner reflection';exception when insufficient_privilege then null;end;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"96000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
set local role authenticated;
do $$begin
 if exists(select 1 from public.player_reflections) then raise exception 'FAIL: another account read private reflection';end if;
 begin insert into public.player_reflections(owner_id,match_id,note) values('96000000-0000-4000-8000-000000000002','96000000-0000-4000-8000-000000000040','Not my match');raise exception 'FAIL: reflection on unclaimed match';exception when insufficient_privilege then null;end;
 update public.player_reflections set note='Hijacked';
 if found then raise exception 'FAIL: another account edited private reflection';end if;
 delete from public.player_reflections;
 if found then raise exception 'FAIL: another account erased private reflection';end if;
end $$;
reset role;
set local role anon;
do $$begin
 begin perform 1 from public.player_reflections;raise exception 'FAIL: anonymous reflection read';exception when insufficient_privilege then null;end;
 if public.rallyq_public_player('96000000-0000-4000-8000-000000000020')::text like '%Private reflection%' then raise exception 'FAIL: reflection leaked through public profile';end if;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"96000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
set local role authenticated;
delete from public.player_reflections where match_id='96000000-0000-4000-8000-000000000040';
do $$begin if exists(select 1 from public.player_reflections) then raise exception 'FAIL: owner could not delete reflection';end if;end $$;
reset role;
select 'Private match reflections PASS';
rollback;
