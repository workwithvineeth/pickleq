-- Stale referee saves can't overwrite the desk (20261205120000_score_revision_guard). Runs as the database owner to set up
-- a small approved tournament with a referee link and a desk, then saves as the referee (anon). Rolls back.
-- Expected: no row says FAIL.
begin;
create temp table out (step int, result text) on commit drop;
create temp table ids (k text primary key, v text) on commit drop;
grant all on out, ids to authenticated, anon;

do $$
declare
  c uuid := (select id from public.clubs where name = 'Pickleyard');
  t uuid; d uuid; p1 uuid; p2 uuid; p3 uuid; p4 uuid; ea uuid; eb uuid; m uuid; tok text; pin text; dtok text; dpin text; r jsonb;
begin
  insert into public.tournaments (club_id, name, start_date, status, is_public, approval) values (c, 'Revision Rollback', current_date, 'live', true, 'approved') returning id into t;
  insert into public.divisions (tournament_id, club_id, name, kind, format, pools, advance) values (t, c, 'Open Doubles', 'doubles', '{"bestOf":1,"pointsTo":11}', 1, 0) returning id into d;
  insert into public.club_players (club_id, name) values (c, 'Mira Revision') returning id into p1;
  insert into public.club_players (club_id, name) values (c, 'Tara Revision') returning id into p2;
  insert into public.club_players (club_id, name) values (c, 'Uma Revision') returning id into p3;
  insert into public.club_players (club_id, name) values (c, 'Vani Revision') returning id into p4;
  insert into public.entries (division_id, club_id, player_ids, pool) values (d, c, array[p1, p2], 1) returning id into ea;
  insert into public.entries (division_id, club_id, player_ids, pool) values (d, c, array[p3, p4], 1) returning id into eb;
  insert into public.club_matches (club_id, tournament_id, division_id, stage, pool, court, entry_a, entry_b, side_a, side_b, format, status, games, revision)
    values (c, t, d, 'pool', 1, 1, ea, eb, array[p1, p2], array[p3, p4], '{"bestOf":1,"pointsTo":11}', 'live', '[]', 42) returning id into m;
  insert into public.scorer_links (tournament_id, club_id, court) values (t, c, 1) returning token into tok;
  select tp.pin into pin from public.tournament_pins tp where tp.tournament_id = t;
  select td.token, td.pin into dtok, dpin from public.tournament_desks td where td.tournament_id = t;
  insert into ids values ('m', m::text), ('tok', tok), ('pin', pin), ('dtok', dtok), ('dpin', dpin);

  insert into out values (1, case when (select revision from public.club_matches where id = m) = 0
    then 'a new match starts at revision 0 (a client can''t pick it)' else 'FAIL insert kept the client''s revision' end);
  update public.club_matches set court = 1, slot = 3 where id = m;
  insert into out values (2, case when (select revision from public.club_matches where id = m) = 0
    then 'moving a match doesn''t change its revision' else 'FAIL court/time move bumped the revision' end);
  update public.club_matches set revision = 99 where id = m;
  insert into out values (3, case when (select revision from public.club_matches where id = m) = 0
    then 'a client can''t set the revision' else 'FAIL revision was written directly' end);
  insert into out values (4, case when not has_function_privilege('anon', 'public.bump_club_match_revision()', 'execute')
    and not has_function_privilege('authenticated', 'public.bump_club_match_revision()', 'execute')
    then 'client roles can''t call the revision trigger function' else 'FAIL trigger function callable by a client' end);
end $$;

set local role anon;
do $$
declare
  r jsonb; m uuid := (select v::uuid from ids where k = 'm');
  tok text := (select v from ids where k = 'tok'); pin text := (select v from ids where k = 'pin');
  dtok text := (select v from ids where k = 'dtok'); dpin text := (select v from ids where k = 'dpin');
  g1 jsonb := '[{"a":1,"b":0,"points":"A","rallies":"A","serve":"A","mode":"sideout"}]';
  g2 jsonb := '[{"a":2,"b":0,"points":"AA","rallies":"AA","serve":"A","mode":"sideout"}]';
  g3 jsonb := '[{"a":3,"b":0,"points":"AAA","rallies":"AAA","serve":"A","mode":"sideout"}]';
  desk jsonb := '[{"a":1,"b":0,"points":"A","rallies":"AB","serve":"A","mode":"sideout"}]';
  cur jsonb;
begin
  r := public.scorer_save(tok, pin, m, g1, 'live', null, current_date, 0);
  insert into out values (5, case when r ->> 'ok' = 'true' and (r ->> 'revision')::int = 1 then 'referee save on the current revision is accepted and returns the new one'
    else 'FAIL first save ' || r::text end);
  r := public.scorer_save(tok, pin, m, g2, 'live', null, current_date, 1);
  insert into out values (6, case when r ->> 'ok' = 'true' and (r ->> 'revision')::int = 2 then 'back-to-back taps chain on the returned revision'
    else 'FAIL second tap ' || r::text end);
  r := public.scorer_save(tok, pin, m, g2, 'live', null, current_date, 1);
  insert into out values (7, case when r ->> 'ok' = 'true' and (r ->> 'revision')::int = 2 then 'the same score sent again (lost answer) is accepted without a new revision'
    else 'FAIL resend of the same score ' || r::text end);

  -- The desk corrects the score (one rally was wrong).
  r := public.desk_save_score(dtok, dpin, m, desk, 'live', null, current_date);
  -- Visitors can't read club_matches, so the referee's own match list is the witness.
  select x into cur from jsonb_array_elements(public.scorer_open(tok, pin) -> 'matches') x where x ->> 'id' = m::text;
  insert into out values (8, case when r ->> 'ok' = 'true' and (cur ->> 'revision')::int = 3
    then 'a desk save bumps the revision' else 'FAIL desk save ' || coalesce(r::text, 'null') end);

  -- The referee's pad still holds the old score and taps again.
  r := public.scorer_save(tok, pin, m, g3, 'live', null, current_date, 2);
  insert into out values (9, case when r ->> 'code' = 'stale_score' and r ->> 'error' = 'The desk changed this score.'
    and (r ->> 'revision')::int = 3 and r -> 'games' = desk and r ->> 'status' = 'live'
    then 'a stale referee save is refused with stale_score and the current score' else 'FAIL stale save ' || r::text end);
  select x into cur from jsonb_array_elements(public.scorer_open(tok, pin) -> 'matches') x where x ->> 'id' = m::text;
  insert into out values (10, case when cur -> 'games' = desk and (cur ->> 'revision')::int = 3
    then 'the desk''s score (and its rally history) is untouched after the refusal' else 'FAIL desk score overwritten' end);

  -- A stale "final score" is refused too, so a queued result can't finish the match over the desk's correction.
  r := public.scorer_save(tok, pin, m, '[{"a":11,"b":0,"points":"AAAAAAAAAAA"}]', 'done', 'A', current_date, 2);
  select x into cur from jsonb_array_elements(public.scorer_open(tok, pin) -> 'matches') x where x ->> 'id' = m::text;
  insert into out values (11, case when r ->> 'code' = 'stale_score' and cur ->> 'status' = 'live' and (cur ->> 'revision')::int = 3
    then 'a stale final result is refused' else 'FAIL stale final ' || r::text end);

  -- After reloading, the pad continues from the desk's score.
  r := public.scorer_save(tok, pin, m, '[{"a":2,"b":0,"points":"AA","rallies":"ABA","serve":"A","mode":"sideout"}]', 'live', null, current_date, 3);
  insert into out values (12, case when r ->> 'ok' = 'true' and (r ->> 'revision')::int = 4 then 'after reloading, the referee continues on the new revision'
    else 'FAIL save after reload ' || r::text end);

  -- Rollout: an older pad sends no revision. Still accepted (and still bumps), so no referee is locked out mid-event.
  r := public.scorer_save(p_token => tok, p_pin => pin, p_match => m, p_games => g3, p_status => 'live', p_winner => null, p_played_on => current_date);
  insert into out values (13, case when r ->> 'ok' = 'true' and (r ->> 'revision')::int = 5 then 'an older pad without a revision is still accepted during rollout'
    else 'FAIL old pad save ' || r::text end);

  -- The earlier refusals still come first: wrong PIN and cancelled matches are not reported as stale.
  r := public.scorer_save(tok, 'nope', m, g3, 'live', null, current_date, 0);
  insert into out values (14, case when r ? 'error' and not (r ? 'code') and not (r ? 'games') then 'a wrong PIN never reveals the current score'
    else 'FAIL wrong PIN ' || r::text end);

  r := public.scorer_open(tok, pin);
  insert into out values (15, case when (select (x ->> 'revision')::int from jsonb_array_elements(r -> 'matches') x where x ->> 'id' = m::text) = 5
    then 'the referee''s match list carries each match''s revision' else 'FAIL scorer_open revision ' || r::text end);
end $$;
reset role;

-- An organiser's audited correction also bumps the revision, so a pad based on the old result is refused too.
do $$
declare m uuid := (select v::uuid from ids where k = 'm'); before int;
begin
  update public.club_matches set status = 'done', winner = 'A', games = '[{"a":11,"b":3,"points":""}]' where id = m;
  before := (select revision from public.club_matches where id = m);
  perform set_config('paddleq.correcting_match', m::text, true);
  update public.club_matches set games = '[{"a":11,"b":4,"points":""}]' where id = m;
  perform set_config('paddleq.correcting_match', '', true);
  insert into out values (16, case when (select revision from public.club_matches where id = m) = before + 1
    then 'a correction of a finished match bumps the revision' else 'FAIL correction did not bump' end);
end $$;

select step, result from out order by step;
rollback;
