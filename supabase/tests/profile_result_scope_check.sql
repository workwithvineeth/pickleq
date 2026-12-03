-- Presentation scope applies before/after claiming, including legacy private history and live events.
begin;
insert into auth.users(id,email) values('98000000-0000-4000-8000-000000000001','scope-owner@example.test');
insert into public.clubs(id,name) values('98000000-0000-4000-8000-000000000010','Scope Sample Club'),('98000000-0000-4000-8000-000000000011','Other Scope Sample Club');
insert into public.club_players(id,club_id,name,dupr_id) values
 ('98000000-0000-4000-8000-000000000020','98000000-0000-4000-8000-000000000010','Aster Scope Sample','SCOPE980'),
 ('98000000-0000-4000-8000-000000000021','98000000-0000-4000-8000-000000000011','Aster Scope Alias','SCOPE980'),
 ('98000000-0000-4000-8000-000000000022','98000000-0000-4000-8000-000000000010','Rowan Scope Sample',null);
insert into public.club_player_emails(player_id,club_id,email) values('98000000-0000-4000-8000-000000000020','98000000-0000-4000-8000-000000000010','scope-owner@example.test');
insert into public.tournaments(id,club_id,name,start_date,is_public,approval,status) values
 ('98000000-0000-4000-8000-000000000030','98000000-0000-4000-8000-000000000010','Scope Sample Open',current_date,true,'approved','done'),
 ('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000011','Other Scope Open',current_date,true,'approved','live');
insert into public.divisions(id,club_id,tournament_id,name,kind,format,pools,advance) values
 ('98000000-0000-4000-8000-000000000040','98000000-0000-4000-8000-000000000010','98000000-0000-4000-8000-000000000030','Sample singles','singles','{"pool":{"pointsTo":11}}',1,0),
 ('98000000-0000-4000-8000-000000000041','98000000-0000-4000-8000-000000000010','98000000-0000-4000-8000-000000000030','Sample doubles','doubles','{"pool":{"pointsTo":11}}',1,0),
 ('98000000-0000-4000-8000-000000000042','98000000-0000-4000-8000-000000000011','98000000-0000-4000-8000-000000000031','Other singles','singles','{"pool":{"pointsTo":11}}',1,0);
insert into public.club_matches(id,club_id,tournament_id,division_id,stage,side_a,side_b,format,games,status,winner) values
 ('98000000-0000-4000-8000-000000000050','98000000-0000-4000-8000-000000000010','98000000-0000-4000-8000-000000000030','98000000-0000-4000-8000-000000000040','pool',array['98000000-0000-4000-8000-000000000020'::uuid],array['98000000-0000-4000-8000-000000000022'::uuid],'{"pointsTo":11}','[{"a":11,"b":7}]','done','A'),
 ('98000000-0000-4000-8000-000000000051','98000000-0000-4000-8000-000000000010','98000000-0000-4000-8000-000000000030','98000000-0000-4000-8000-000000000041','pool',array['98000000-0000-4000-8000-000000000020'::uuid],array['98000000-0000-4000-8000-000000000022'::uuid],'{"pointsTo":11}','[{"a":5,"b":11}]','done','B'),
 ('98000000-0000-4000-8000-000000000052','98000000-0000-4000-8000-000000000011','98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000042','pool',array['98000000-0000-4000-8000-000000000021'::uuid],array['98000000-0000-4000-8000-000000000022'::uuid],'{"pointsTo":11}','[{"a":11,"b":9}]','done','A');
update public.tournaments set public_slug='scope-live-980' where id='98000000-0000-4000-8000-000000000031';
insert into public.club_matches(club_id,tournament_id,division_id,stage,side_a,side_b,format,games,status) values
 ('98000000-0000-4000-8000-000000000011','98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000042','pool',array['98000000-0000-4000-8000-000000000021'::uuid],array['98000000-0000-4000-8000-000000000022'::uuid],'{"pointsTo":11}','[]','scheduled');
do $$begin
 if jsonb_array_length(public.rallyq_public_player('98000000-0000-4000-8000-000000000020')->'official')<>3 then raise exception 'FAIL: default result scope changed';end if;
end $$;
update public.player_studio_profiles set result_tournament_id='98000000-0000-4000-8000-000000000030',result_kind='singles' where dupr_id='SCOPE980';
set local role anon;
do $$declare p jsonb;begin
 p:=public.rallyq_public_player('98000000-0000-4000-8000-000000000021');
 if jsonb_array_length(p->'official')<>1 or p->'official'->0->>'id'<>'98000000-0000-4000-8000-000000000050' then raise exception 'FAIL: public profile included excluded event/format';end if;
 if jsonb_array_length(p->'live_events')<>0 then raise exception 'FAIL: excluded event leaked into live widgets';end if;
 begin perform public.studio_result_in_scope((p->>'profile_id')::uuid,'98000000-0000-4000-8000-000000000030','singles');raise exception 'FAIL: internal result scope helper is public';exception when insufficient_privilege then null;end;
end $$;
reset role;
select set_config('request.jwt.claims','{"sub":"98000000-0000-4000-8000-000000000001","email":"scope-owner@example.test","role":"authenticated"}',true);
set local role authenticated;
do $$declare p jsonb;begin
 p:=public.studio_profile_claim_preview((public.studio_dupr_profile('SCOPE980')->>'profile_id')::uuid);
 if (p->>'matches')::int<>1 or(p->>'wins')::int<>1 then raise exception 'FAIL: claim preview totals ignore result scope';end if;
 perform public.studio_claim(null,'98000000-0000-4000-8000-000000000020',true,'SCOPE980','Aster Scope Sample');
 if(select count(*) from jsonb_array_elements(public.studio_official_history()) h where h->>'tournament_id' in ('98000000-0000-4000-8000-000000000030','98000000-0000-4000-8000-000000000031'))<>1 then raise exception 'FAIL: claiming restored excluded legacy/alias matches';end if;
 p:=public.rallyq_public_player('98000000-0000-4000-8000-000000000020');
 if not(p->>'mine')::boolean or jsonb_array_length(p->'official')<>1 then raise exception 'FAIL: claim altered profile result scope';end if;
end $$;
reset role;
-- The original verifier can be from a different club than the selected result edition.
update public.player_studio_profiles set result_tournament_id='98000000-0000-4000-8000-000000000031' where dupr_id='SCOPE980';
do $$declare p jsonb;begin
 p:=public.studio_match_summary('98000000-0000-4000-8000-000000000020');
 if(p->>'matches')::int<>1 or(p->>'wins')::int<>1 then raise exception 'FAIL: preview lost scoped results from another linked roster';end if;
end $$;
do $$begin
 if(select count(*) from public.club_matches where tournament_id in ('98000000-0000-4000-8000-000000000030','98000000-0000-4000-8000-000000000031'))<>4 then raise exception 'FAIL: presentation scope changed tournament records';end if;
end $$;
select 'Profile result scope before and after claim PASS';
rollback;
