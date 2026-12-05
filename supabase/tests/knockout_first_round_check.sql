-- The first knockout round is made on the server the moment the last pool match finishes (5 Dec 2026). BigShots shape: 3 pools of 4,
-- top 2 each plus the 2 best third-placed teams (most wins, then points difference) = 8 quarter-finals. Rolls back; problems raise "FAIL: …".
begin;
create temp table ids (k text primary key, v uuid) on commit drop;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
insert into ids select k, gen_random_uuid() from unnest(array['club', 't', 'div']) k;
insert into ids select 'e' || p || n, gen_random_uuid() from generate_series(1, 3) p, generate_series(1, 4) n;
insert into public.clubs (id, name) values (pg_temp.id('club'), 'First Round Check Club');
insert into public.tournaments (id, club_id, name, start_date, courts, approval) values (pg_temp.id('t'), pg_temp.id('club'), 'First Round Cup', current_date + 3, 4, 'approved');
insert into public.divisions (id, tournament_id, club_id, name, kind, format, pools, advance) values
  (pg_temp.id('div'), pg_temp.id('t'), pg_temp.id('club'), 'Open Doubles', 'doubles',
   '{"pool":{"pointsTo":11,"bestOf":1,"scoring":"sideout"},"ko":{"pointsTo":11,"bestOf":1,"scoring":"sideout"},"stages":{"qf":{"pointsTo":15,"bestOf":1,"scoring":"sideout"}},"extra":2,"tieBreak":"diff"}', 3, 2);
insert into public.entries (id, division_id, club_id, player_ids, seed, pool)
  select pg_temp.id('e' || p || n), pg_temp.id('div'), pg_temp.id('club'), array[gen_random_uuid(), gen_random_uuid()], (p - 1) * 4 + n, p
  from generate_series(1, 3) p, generate_series(1, 4) n;
-- Round robin in each pool. The lower number wins; the margin makes the third places differ on points difference:
-- pool 1's third wins 11-9 (diff -16 overall), pool 2's 11-5, pool 3's 11-3 (best), so pools 3 and 2 send their third.
insert into public.club_matches (id, club_id, tournament_id, division_id, stage, pool, round, slot, court, entry_a, entry_b, side_a, side_b, format, games, status)
  select gen_random_uuid(), pg_temp.id('club'), pg_temp.id('t'), pg_temp.id('div'), 'pool', p, 1, a, p, pg_temp.id('e' || p || a), pg_temp.id('e' || p || b),
    (select player_ids from public.entries where id = pg_temp.id('e' || p || a)), (select player_ids from public.entries where id = pg_temp.id('e' || p || b)),
    '{"pointsTo":11,"bestOf":1,"scoring":"sideout"}',
    jsonb_build_array(jsonb_build_object('a', 11, 'b', case when a = 3 then (array[9, 5, 3])[p] else 2 end)), 'scheduled'
  from generate_series(1, 3) p, generate_series(1, 4) a, generate_series(1, 4) b where a < b;

do $$ declare n int; r record; got text[]; begin
  update public.club_matches set status = 'done', winner = 'A' where division_id = pg_temp.id('div') and stage = 'pool' and not (pool = 3 and entry_a = pg_temp.id('e33'));
  if exists (select 1 from public.club_matches where division_id = pg_temp.id('div') and stage <> 'pool') then
    raise exception 'FAIL: knockouts made before every pool match finished'; end if;
  update public.club_matches set status = 'done', winner = 'A' where division_id = pg_temp.id('div') and stage = 'pool' and status <> 'done';
  select count(*) into n from public.club_matches where division_id = pg_temp.id('div') and stage = 'qf' and round = 1;
  if n <> 4 then raise exception 'FAIL: % quarter-finals made, expected 4', n; end if;
  -- Seeds: winners 1-3 (pool order by record: all 3-0 with the same diff, so seed), runners-up 4-6, then thirds of pools 3 and 2.
  -- Bracket order 1v8, 4v5, 2v7, 3v6; same-pool pairs are swapped apart where possible.
  select array_agg((select pool::text || '-' || seed from public.entries where id = m.entry_a) || ' v ' || (select pool::text || '-' || seed from public.entries where id = m.entry_b) order by m.bracket_pos)
    into got from public.club_matches m where m.division_id = pg_temp.id('div') and m.stage = 'qf';
  if exists (select 1 from public.club_matches m join public.entries ea on ea.id = m.entry_a join public.entries eb on eb.id = m.entry_b
             where m.division_id = pg_temp.id('div') and m.stage = 'qf' and ea.pool = eb.pool) then
    raise exception 'FAIL: same-pool quarter-final %', got; end if;
  if not exists (select 1 from public.club_matches m where m.division_id = pg_temp.id('div') and m.stage = 'qf' and pg_temp.id('e33') in (m.entry_a, m.entry_b))
     or not exists (select 1 from public.club_matches m where m.division_id = pg_temp.id('div') and m.stage = 'qf' and pg_temp.id('e23') in (m.entry_a, m.entry_b))
     or exists (select 1 from public.club_matches m where m.division_id = pg_temp.id('div') and m.stage = 'qf' and pg_temp.id('e13') in (m.entry_a, m.entry_b)) then
    raise exception 'FAIL: wrong best thirds went through %', got; end if;
  for r in select * from public.club_matches where division_id = pg_temp.id('div') and stage = 'qf' loop
    if (r.format ->> 'pointsTo')::int <> 15 then raise exception 'FAIL: quarter-final not using its own format'; end if;
    if r.slot < 4 or r.court is null or cardinality(r.side_a) <> 2 or r.status <> 'scheduled' then raise exception 'FAIL: quarter-final slot/court/players wrong'; end if;
  end loop;
  -- Saving a pool result again, or a staff screen adding the same round, never makes a second set.
  update public.club_matches set status = 'done' where division_id = pg_temp.id('div') and stage = 'pool' and pool = 1;
  if public.knockout_first_round_build(pg_temp.id('div')) <> 0 then raise exception 'FAIL: the first round was built twice'; end if;
  select count(*) into n from public.club_matches where division_id = pg_temp.id('div') and stage = 'qf' and status <> 'void';
  if n <> 4 then raise exception 'FAIL: % quarter-finals after a second save', n; end if;
  -- Then the semi-final follows on its own (20261130190000).
  update public.club_matches set status = 'done', winner = 'A', games = '[{"a":15,"b":3}]' where division_id = pg_temp.id('div') and stage = 'qf' and bracket_pos in (0, 1);
  if not exists (select 1 from public.club_matches where division_id = pg_temp.id('div') and stage = 'sf') then raise exception 'FAIL: no semi-final after the quarter-finals'; end if;
end $$;

do $$ begin
  set local role authenticated;
  begin perform public.knockout_first_round_build(gen_random_uuid()); raise exception 'FAIL: knockout_first_round_build callable by users';
  exception when insufficient_privilege then null; when others then if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

select 'knockout_first_round_check: OK' as result;
rollback;
