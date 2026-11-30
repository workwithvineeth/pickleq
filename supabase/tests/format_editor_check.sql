-- RQ-03. Run on the local test database. Everything rolls back.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000f1', 'format-staff@example.test'),
  ('00000000-0000-4000-8000-0000000000f2', 'format-outsider@example.test');
create temp table format_ids (key text primary key, id uuid) on commit drop;
grant all on format_ids to authenticated;
create function pg_temp.fid(k text) returns uuid language sql as $$ select id from format_ids where key = k $$;
create function pg_temp.fmt(points integer) returns jsonb language sql as $$
  select jsonb_build_object('pointsTo', points, 'bestOf', 1, 'golden', false, 'scoring', 'sideout')
$$;
create function pg_temp.settings(pool integer, semi integer, tie text default 'h2h') returns jsonb language sql as $$
  select jsonb_build_object('pool', pg_temp.fmt(pool), 'ko', pg_temp.fmt(11),
    'stages', jsonb_build_object('sf', pg_temp.fmt(semi)), 'tieBreak', tie)
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
insert into format_ids values ('club', public.create_club('Format Check Club', 'Hyderabad', 'Format Staff'));
reset role;
insert into format_ids select key, gen_random_uuid() from unnest(array['t', 'd', 'played', 'live', 'rallies', 'unplayed', 'semi', 'void']) key;
insert into public.tournaments (id, club_id, name, start_date, approval)
  values (pg_temp.fid('t'), pg_temp.fid('club'), 'Format Check Cup', current_date + 3, 'approved');
-- Flat legacy settings, plus shape metadata that the format editor must preserve.
insert into public.divisions (id, tournament_id, club_id, name, kind, format, pools, advance)
  values (pg_temp.fid('d'), pg_temp.fid('t'), pg_temp.fid('club'), 'Open', 'singles', pg_temp.fmt(11) || '{"extra":1}'::jsonb, 2, 2);
insert into public.club_matches (id, club_id, tournament_id, division_id, stage, format)
  select id, pg_temp.fid('club'), pg_temp.fid('t'), pg_temp.fid('d'), 'pool', pg_temp.fmt(11)
  from format_ids where key in ('played', 'live', 'rallies', 'unplayed', 'void');
update public.club_matches set status = 'void' where id = pg_temp.fid('void');

set local role authenticated;
do $$ declare result jsonb; begin
  result := public.division_set_format(pg_temp.fid('d'), pg_temp.settings(15, 21, 'diff') || '{"shape":"ko","extra":9}'::jsonb);
  if result <> '{"updated_matches":4,"locked_stages":[]}'::jsonb then raise exception 'FAIL: staff pre-start result %', result; end if;
  if (select format -> 'extra' from public.divisions where id = pg_temp.fid('d')) <> '1'::jsonb
    or (select format ? 'shape' from public.divisions where id = pg_temp.fid('d')) then raise exception 'FAIL: shape changed'; end if;
  if not exists (select 1 from public.format_changes where division_id = pg_temp.fid('d') and actor = auth.uid()
      and at is not null and old_format ->> 'pointsTo' = '11' and new_format -> 'pool' = pg_temp.fmt(15)) then
    raise exception 'FAIL: missing staff audit row';
  end if;
  perform public.division_set_format(pg_temp.fid('d'), pg_temp.settings(15, 21, 'diff'));
  if (select count(*) from public.format_changes where division_id = pg_temp.fid('d')) <> 1 then raise exception 'FAIL: no-op was audited'; end if;
  begin
    perform public.division_set_format(pg_temp.fid('d'), jsonb_set(pg_temp.settings(15, 21), '{pool,golden}', 'null'));
    raise exception 'FAIL: invalid format was accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.division_set_format(pg_temp.fid('d'), pg_temp.settings(15, 21), true);
    raise exception 'FAIL: staff override was accepted';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f2","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.division_set_format(pg_temp.fid('d'), pg_temp.settings(11, 11));
    raise exception 'FAIL: outsider changed format';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.format_changes) then raise exception 'FAIL: outsider can read audit rows'; end if;
end $$;

reset role;
update public.club_matches set status = 'done', winner = 'A', games = '[{"a":15,"b":4}]' where id = pg_temp.fid('played');
update public.club_matches set status = 'live' where id = pg_temp.fid('live');
update public.club_matches set games = '[{"a":0,"b":0,"rallies":"B"}]' where id = pg_temp.fid('rallies');
insert into public.club_matches (id, club_id, tournament_id, division_id, stage, format)
  values (pg_temp.fid('semi'), pg_temp.fid('club'), pg_temp.fid('t'), pg_temp.fid('d'), 'sf', pg_temp.fmt(11));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
do $$ declare result jsonb; begin
  if (select format from public.club_matches where id = pg_temp.fid('semi')) <> pg_temp.fmt(21) then
    raise exception 'FAIL: new knockout did not use saved round format'; end if;
  begin
    perform public.division_set_format(pg_temp.fid('d'), pg_temp.settings(21, 21, 'diff'));
    raise exception 'FAIL: started round was editable';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    perform public.division_set_format(pg_temp.fid('d'), pg_temp.settings(15, 21, 'h2h'));
    raise exception 'FAIL: tie-break was editable after knockouts';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    update public.divisions set format = pg_temp.settings(21, 21) where id = pg_temp.fid('d');
    raise exception 'FAIL: direct division update bypassed the lock';
  exception when insufficient_privilege then null; end;
  result := public.division_set_format(pg_temp.fid('d'), pg_temp.settings(15, 15, 'diff'));
  if result <> '{"updated_matches":1,"locked_stages":["pool","tieBreak"]}'::jsonb
     or (select format from public.club_matches where id = pg_temp.fid('semi')) <> pg_temp.fmt(15) then
    raise exception 'FAIL: unlocked semi-final was not updated: %', result; end if;
end $$;

-- The locally seeded platform admin is not a member of the test club.
select set_config('request.jwt.claims', '{"sub":"81b32feb-1a70-47c3-b0b4-9eb4a81a12dd","role":"authenticated"}', true);
do $$ declare result jsonb; begin
  result := public.division_set_format(pg_temp.fid('d'), pg_temp.settings(21, 15, 'h2h'), true);
  if result <> '{"updated_matches":1,"locked_stages":["pool","tieBreak"]}'::jsonb then
    raise exception 'FAIL: admin override result %', result; end if;
  if not exists (select 1 from public.format_changes where division_id = pg_temp.fid('d') and actor = auth.uid()
      and old_format -> 'pool' = pg_temp.fmt(15) and new_format -> 'pool' = pg_temp.fmt(21)) then
    raise exception 'FAIL: missing admin audit row'; end if;
end $$;

reset role;
do $$ begin
  if (select format from public.club_matches where id = pg_temp.fid('unplayed')) <> pg_temp.fmt(21)
     or exists (select 1 from public.club_matches where id in (pg_temp.fid('played'), pg_temp.fid('live'), pg_temp.fid('rallies')) and format <> pg_temp.fmt(15))
     or (select format from public.club_matches where id = pg_temp.fid('void')) <> pg_temp.fmt(11) then
    raise exception 'FAIL: override modified a played, live, scored, or cancelled match';
  end if;
  if has_function_privilege('anon', 'public.division_set_format(uuid,jsonb,boolean)', 'execute')
    or has_function_privilege('authenticated', 'public.division_stage_format(jsonb,text)', 'execute')
    or has_table_privilege('authenticated', 'public.format_changes', 'insert') then
    raise exception 'FAIL: unexpected public permissions'; end if;
end $$;
select 'format_editor_check: OK';
rollback;
