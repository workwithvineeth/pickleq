begin;
insert into public.clubs(id,name) values('99100000-0000-4000-8000-000000000010','Identity Correction Sample');
insert into public.club_players(id,club_id,name) values('99100000-0000-4000-8000-000000000020','99100000-0000-4000-8000-000000000010','Original Missing ID Sample');
create temp table correction_identity_state as select studio_profile_id as original from public.club_players where id='99100000-0000-4000-8000-000000000020';
update public.club_players set dupr_id='CORRECT991' where id='99100000-0000-4000-8000-000000000020';
do $$declare p uuid;begin
 select studio_profile_id into p from public.club_players where id='99100000-0000-4000-8000-000000000020';
 if public.studio_profile_anchor(p)<>'99100000-0000-4000-8000-000000000020'::uuid then raise exception 'FAIL: adding missing DUPR lost original verifier';end if;
end $$;
update public.club_players set dupr_id='CORRECT992' where id='99100000-0000-4000-8000-000000000020';
do $$declare p uuid;begin
 select studio_profile_id into p from public.club_players where id='99100000-0000-4000-8000-000000000020';
 if public.studio_profile_anchor(p)<>'99100000-0000-4000-8000-000000000020'::uuid then raise exception 'FAIL: correcting DUPR lost original verifier';end if;
 if exists(select 1 from public.player_studio_profiles where dupr_id='CORRECT991') then raise exception 'FAIL: unused incorrect DUPR stayed reserved';end if;
end $$;
insert into public.club_players(id,club_id,name,dupr_id) values('99100000-0000-4000-8000-000000000021','99100000-0000-4000-8000-000000000010','Later Alias Sample','CORRECT992');
delete from public.club_players where id='99100000-0000-4000-8000-000000000020';
update public.club_players set name='Updated Later Alias Sample' where id='99100000-0000-4000-8000-000000000021';
do $$declare p uuid;begin
 select studio_profile_id into p from public.club_players where id='99100000-0000-4000-8000-000000000021';
 if public.studio_profile_anchor(p) is not null then raise exception 'FAIL: missing original verifier promoted a later alias';end if;
end $$;
select 'Identity correction trigger provenance PASS';
rollback;
