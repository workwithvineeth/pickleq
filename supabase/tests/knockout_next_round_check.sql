-- The next knockout round is made on the server as soon as both feeder matches finish (30 Nov 2026). Rolls back; problems raise "FAIL: …".
begin;
insert into auth.users (id, email, aud, role, instance_id) values
  ('00000000-0000-4000-8000-0000000000e1', 'ko-owner@example.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
create temp table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
insert into ids values ('club', public.create_club('Knockout Check Club', 'Hyderabad', 'Owner'));
reset role;
insert into ids select k, gen_random_uuid() from unnest(array['t', 'div', 'e1', 'e2', 'e3', 'e4', 'q0', 'q1', 'q2', 'q3']) k;
insert into public.tournaments (id, club_id, name, start_date, approval) values (pg_temp.id('t'), pg_temp.id('club'), 'KO Cup', current_date + 3, 'approved');
insert into public.divisions (id, tournament_id, club_id, name, kind, format, pools, advance) values
  (pg_temp.id('div'), pg_temp.id('t'), pg_temp.id('club'), 'Open Doubles', 'doubles',
   '{"pool":{"pointsTo":11,"bestOf":1,"scoring":"sideout"},"ko":{"pointsTo":11,"bestOf":1,"scoring":"sideout"},"stages":{"sf":{"pointsTo":15,"bestOf":1,"scoring":"sideout"}},"tieBreak":"diff"}', 1, 4);
insert into public.entries (id, division_id, club_id, player_ids, seed, pool)
  select pg_temp.id('e' || n), pg_temp.id('div'), pg_temp.id('club'), array[gen_random_uuid(), gen_random_uuid()], n, 1 from generate_series(1, 4) n;
-- Quarter-finals at positions 0-3: winners of 0 and 1 meet in semi-final 0.
insert into public.club_matches (id, club_id, tournament_id, division_id, stage, round, bracket_pos, slot, court, entry_a, entry_b, side_a, side_b, format, games, status)
  select pg_temp.id('q' || p), pg_temp.id('club'), pg_temp.id('t'), pg_temp.id('div'), 'qf', 1, p, 4, p + 1,
    pg_temp.id('e' || (p + 1)), pg_temp.id('e' || (4 - p)), '{}'::uuid[], '{}'::uuid[], '{"pointsTo":11,"bestOf":1,"scoring":"sideout"}', '[]', 'scheduled'
  from generate_series(0, 3) p;

do $$ declare sf public.club_matches; n int; begin
  update public.club_matches set status = 'done', winner = 'A', games = '[{"a":11,"b":5,"points":""}]' where id = pg_temp.id('q0');
  if exists (select 1 from public.club_matches where division_id = pg_temp.id('div') and stage = 'sf') then
    raise exception 'FAIL: semi-final made before both quarter-finals finished'; end if;
  update public.club_matches set status = 'done', winner = 'B', games = '[{"a":7,"b":11,"points":""}]' where id = pg_temp.id('q1');
  select * into sf from public.club_matches where division_id = pg_temp.id('div') and stage = 'sf';
  if sf.id is null then raise exception 'FAIL: no semi-final after both quarter-finals finished'; end if;
  if sf.entry_a <> pg_temp.id('e1') or sf.entry_b <> pg_temp.id('e3') then raise exception 'FAIL: wrong teams in the semi-final'; end if;
  if sf.bracket_pos <> 0 or sf.round <> 2 then raise exception 'FAIL: semi-final at the wrong place (% / %)', sf.bracket_pos, sf.round; end if;
  if (sf.format ->> 'pointsTo')::int <> 15 then raise exception 'FAIL: semi-final not using its own format (%)', sf.format; end if;
  if sf.court is null or sf.slot <> 5 then raise exception 'FAIL: semi-final has no court or the wrong time slot'; end if;
  if cardinality(sf.side_a) <> 2 then raise exception 'FAIL: semi-final players missing'; end if;
  -- Saving the same result again never makes a second semi-final.
  -- The other quarter-final in this half finishing again (a second save) and a staff screen adding the same round both leave one.
  update public.club_matches set status = 'done', winner = 'A' where id = pg_temp.id('q0');
  insert into public.club_matches (id, club_id, tournament_id, division_id, stage, round, bracket_pos, entry_a, entry_b, side_a, side_b, format, games, status)
    values (gen_random_uuid(), pg_temp.id('club'), pg_temp.id('t'), pg_temp.id('div'), 'sf', 2, 0, pg_temp.id('e1'), pg_temp.id('e3'), '{}', '{}', '{"pointsTo":15,"bestOf":1}', '[]', 'scheduled');
  select count(*) into n from public.club_matches where division_id = pg_temp.id('div') and stage = 'sf' and status <> 'void';
  if n <> 1 then raise exception 'FAIL: % semi-finals at position 0', n; end if;
  -- The other half, then the final (knockout default format, 11).
  update public.club_matches set status = 'done', winner = 'A', games = '[{"a":11,"b":2,"points":""}]' where id in (pg_temp.id('q2'), pg_temp.id('q3'));
  update public.club_matches set status = 'done', winner = 'B', games = '[{"a":9,"b":15,"points":""}]'
    where division_id = pg_temp.id('div') and stage = 'sf';
  select * into sf from public.club_matches where division_id = pg_temp.id('div') and stage = 'final';
  if sf.id is null then raise exception 'FAIL: no final after both semi-finals finished'; end if;
  if (sf.format ->> 'pointsTo')::int <> 11 or sf.round <> 3 or sf.bracket_pos <> 0 then raise exception 'FAIL: final in the wrong shape'; end if;
end $$;

do $$ begin
  set local role authenticated;
  begin perform public.knockout_next_round(); raise exception 'FAIL: knockout_next_round callable by users';
  exception when insufficient_privilege then null; when feature_not_supported then null; when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select 'knockout_next_round_check: OK' as result;
rollback;
