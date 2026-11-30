-- RallyQ admins run any club through a support session (30 Nov 2026): a full match day long,
-- renewable, and it never blocks the admin approving that club's tournaments. Rolls back; problems raise "FAIL: …".
begin;
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-4000-8000-0000000000d1', 'as-owner@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-4000-8000-0000000000d2', 'as-stranger@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('00000000-0000-4000-8000-0000000000d3', 'as-admin@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.platform_admins (user_id) values ('00000000-0000-4000-8000-0000000000d3');
create temp table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
set local role authenticated;
select pg_temp.as_user('00000000-0000-4000-8000-0000000000d1');
insert into ids values ('club', public.create_club('Support Check Club', 'Hyderabad', 'Owner'));
reset role;
insert into ids values ('cup', gen_random_uuid()), ('own', gen_random_uuid());
insert into public.tournaments (id, club_id, name, start_date, approval, approval_requested_at) values
  (pg_temp.id('cup'), pg_temp.id('club'), 'Support Cup', current_date + 7, 'submitted', now());
set local role authenticated;

do $$ declare until timestamptz; begin
  -- Nobody else can call the private helper.
  perform pg_temp.as_user('00000000-0000-4000-8000-0000000000d2');
  begin perform public.is_real_staff(pg_temp.id('club')); raise exception 'FAIL: is_real_staff callable by users';
  exception when insufficient_privilege then null; end;

  -- The admin opens the club for support: rights for a full match day.
  perform pg_temp.as_user('00000000-0000-4000-8000-0000000000d3');
  until := public.admin_start_support(pg_temp.id('club'), 'RallyQ admin opened the club');
  if until < now() + interval '15 hours' then raise exception 'FAIL: support session shorter than a match day (%)', until; end if;
  if not public.is_admin(pg_temp.id('club')) then raise exception 'FAIL: support session gave no rights'; end if;

end $$;

-- Almost out of time: renewing while it runs pushes the end out again, without a second row.
reset role;
update public.club_members set support_until = now() + interval '10 minutes'
  where club_id = pg_temp.id('club') and user_id = '00000000-0000-4000-8000-0000000000d3';
set local role authenticated;
do $$ declare again timestamptz; r jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-0000000000d3');
  again := public.admin_start_support(pg_temp.id('club'), 'Still running the desk');
  if again < now() + interval '15 hours' then raise exception 'FAIL: support session not renewed'; end if;
  if (select count(*) from public.club_members where club_id = pg_temp.id('club') and user_id = '00000000-0000-4000-8000-0000000000d3') <> 1 then
    raise exception 'FAIL: renewal added a second membership'; end if;

  -- A support session is not "organising": the queue says not mine, and the admin can approve.
  if (select (q->>'mine')::boolean from jsonb_array_elements(public.approval_queue()) q where q->>'id' = pg_temp.id('cup')::text) then
    raise exception 'FAIL: support session marked the club as mine'; end if;
  r := public.admin_decide_tournament(pg_temp.id('cup'), true);
  if r ? 'error' then raise exception 'FAIL: support session blocked approval: %', r->>'error'; end if;
end $$;

-- A real member still can't approve their own club's tournament.
reset role;
insert into public.club_members (club_id, user_id, role) values (pg_temp.id('club'), '00000000-0000-4000-8000-0000000000d2', 'admin');
insert into public.platform_admins (user_id) values ('00000000-0000-4000-8000-0000000000d2');
insert into public.tournaments (id, club_id, name, start_date, approval, approval_requested_at) values
  (pg_temp.id('own'), pg_temp.id('club'), 'Own Cup', current_date + 8, 'submitted', now());
set local role authenticated;
do $$ declare r jsonb; begin
  perform pg_temp.as_user('00000000-0000-4000-8000-0000000000d2');
  r := public.admin_decide_tournament(pg_temp.id('own'), true);
  if not (r ? 'error') or r->>'error' not like 'You organise this club%' then raise exception 'FAIL: a real organiser approved their own tournament'; end if;
end $$;

select 'admin_support_check: OK' as result;
rollback;
