-- All data is synthetic and rolls back. A claim request never links a profile until a RallyQ admin approves it.
begin;
insert into auth.users(id,email) values
 ('98000000-0000-4000-8000-000000000001','req-admin@example.test'),
 ('98000000-0000-4000-8000-000000000002','req-owner@example.test'),
 ('98000000-0000-4000-8000-000000000003','req-stranger@example.test');
insert into public.platform_admins(user_id) values('98000000-0000-4000-8000-000000000001');
insert into public.clubs(id,name,city) values('98000000-0000-4000-8000-000000000010','Request Sample Club','Hyderabad');
insert into public.club_players(id,club_id,name,dupr_id) values
 ('98000000-0000-4000-8000-000000000020','98000000-0000-4000-8000-000000000010','Request Sample','REQ980'),
 ('98000000-0000-4000-8000-000000000021','98000000-0000-4000-8000-000000000010','No Dupr Sample',null);
create temp table req_state(k text primary key,v text) on commit drop;
grant all on req_state to authenticated;
insert into req_state select 'profile',studio_profile_id::text from public.club_players where id='98000000-0000-4000-8000-000000000020';
insert into req_state select 'nodupr',studio_profile_id::text from public.club_players where id='98000000-0000-4000-8000-000000000021';
create function pg_temp.req_user(u text,e text) returns void language sql as $$select set_config('request.jwt.claims',json_build_object('sub',u,'email',e,'role','authenticated')::text,true)$$;

set local role anon;
do $$begin
 begin perform public.studio_request_claim((select v::uuid from req_state where k='profile'),'Request Sample','REQ980',null);raise exception 'FAIL: anonymous request';exception when insufficient_privilege then null;end;
end $$;
reset role;

select pg_temp.req_user('98000000-0000-4000-8000-000000000003','req-stranger@example.test');
set local role authenticated;
do $$declare j jsonb;begin
 begin perform public.studio_request_claim((select v::uuid from req_state where k='profile'),'Request Sample','WRONG1',null);raise exception 'FAIL: wrong DUPR accepted';exception when others then if sqlerrm not like 'That DUPR ID does not match%' then raise;end if;end;
 j:=public.studio_request_claim((select v::uuid from req_state where k='profile'),'Request Sample','req980','I play at this club');
 if not (j->>'pending')::boolean then raise exception 'FAIL: request not pending';end if;
 j:=public.studio_request_claim((select v::uuid from req_state where k='profile'),'Request Sample','REQ980',null);
 if not (j->>'pending')::boolean then raise exception 'FAIL: duplicate request not idempotent';end if;
 if exists(select 1 from public.club_players where id='98000000-0000-4000-8000-000000000020' and user_id is not null) then raise exception 'FAIL: request linked the profile';end if;
 j:=public.studio_request_claim((select v::uuid from req_state where k='nodupr'),'No Dupr Sample',null,'No DUPR yet');
 if not (j->>'pending')::boolean then raise exception 'FAIL: request without DUPR refused for a profile without DUPR';end if;
 if jsonb_array_length(public.studio_my_claim_requests())<>2 then raise exception 'FAIL: my requests not listed';end if;
 begin perform public.studio_admin_claim_requests();raise exception 'FAIL: player read admin queue';exception when others then if sqlerrm not like 'Only RallyQ admins%' then raise;end if;end;
 begin perform public.studio_admin_decide_claim(1,true,'self approval');raise exception 'FAIL: player approved own request';exception when others then if sqlerrm not like 'Only RallyQ admins%' then raise;end if;end;
 begin perform * from studio_private.claim_requests;raise exception 'FAIL: player read request table';exception when insufficient_privilege then null;end;
end $$;
reset role;

select pg_temp.req_user('98000000-0000-4000-8000-000000000002','req-owner@example.test');
set local role authenticated;
do $$begin perform public.studio_request_claim((select v::uuid from req_state where k='profile'),'Request Sample','REQ980','Real owner');end $$;
reset role;

select pg_temp.req_user('98000000-0000-4000-8000-000000000001','req-admin@example.test');
set local role authenticated;
do $$declare q jsonb;stranger bigint;owner bigint;begin
 q:=public.studio_admin_claim_requests();
 if jsonb_array_length(q)<>3 then raise exception 'FAIL: admin queue has % requests, expected 3',jsonb_array_length(q);end if;
 select (x->>'id')::bigint into stranger from jsonb_array_elements(q) x where x->>'email'='req-stranger@example.test' and x->>'dupr_id'='REQ980';
 select (x->>'id')::bigint into owner from jsonb_array_elements(q) x where x->>'email'='req-owner@example.test';
 begin perform public.studio_admin_decide_claim(owner,true,'');raise exception 'FAIL: approval without reason';exception when others then if sqlerrm not like 'Give a short reason%' then raise;end if;end;
 perform public.studio_admin_decide_claim(owner,true,'Checked on WhatsApp');
 begin perform public.studio_admin_decide_claim(stranger,true,'late approval');raise exception 'FAIL: competing request still open';exception when others then if sqlerrm not like 'This request has already been handled%' then raise;end if;end;
end $$;
reset role;
do $$begin
 if not exists(select 1 from public.club_players where id='98000000-0000-4000-8000-000000000020' and user_id='98000000-0000-4000-8000-000000000002') then raise exception 'FAIL: approval did not link the owner';end if;
 if not exists(select 1 from public.platform_audit where action='studio_claim_request_approved') then raise exception 'FAIL: approval not audited';end if;
end $$;
select 'studio_claim_request_check ok' as result;
rollback;
