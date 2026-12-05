-- Stale referee saves can't overwrite the desk (5 Dec 2026, Vineeth).
--
-- Before: a referee pad that still held an old score could send it after the desk corrected the match, and the old score
-- won. Now every match has a revision number that the database bumps on every score write (referee link, desk, organiser,
-- audited correction, admin fix: all of them go through the trigger below). The referee pad sends the revision its score
-- was based on; when it doesn't match, scorer_save refuses with code 'stale_score' and the current score, and the pad
-- reloads instead of overwriting.
--
-- Rollout: pads still running the old app send no revision (p_revision is null). Those saves are still accepted (and still
-- bump the revision), so no referee is locked out mid-event. A later migration can make p_revision required once every
-- pad has updated.

alter table public.club_matches add column if not exists revision integer not null default 0;

-- The database owns the revision: clients can't set it, and it moves only when the score, status or winner changes
-- (court moves and time changes don't make a referee's next tap stale).
create function public.bump_club_match_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.revision := 0;
  elsif row(new.games, new.status, new.winner) is distinct from row(old.games, old.status, old.winner) then
    new.revision := old.revision + 1;
  else
    new.revision := old.revision;
  end if;
  return new;
end $$;
revoke execute on function public.bump_club_match_revision() from public, anon, authenticated;
create trigger club_matches_bump_revision before insert or update on public.club_matches
  for each row execute function public.bump_club_match_revision();

-- Referee links: same checks as before, plus the revision check. Returns {"ok": true, "revision": n},
-- {"error": "..."} or, for a stale save, {"error": "The desk changed this score.", "code": "stale_score", "revision", "games",
-- "status", "winner"} (the current score, so the pad can show it at once).
drop function public.scorer_save(text, text, uuid, jsonb, text, text, date);
create function public.scorer_save(p_token text, p_pin text, p_match uuid, p_games jsonb, p_status text, p_winner text, p_played_on date,
  p_revision integer default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  m public.club_matches;
  problem text;
  new_winner text := case when p_status = 'done' then p_winner else null end;
  rev integer;
begin
  select * into r from public.scorer_check(p_token, p_pin);
  if r.err is not null then return jsonb_build_object('error', r.err); end if;
  -- Locked, so the check and the write can't be split by a desk save in between.
  select * into m from public.club_matches where id = p_match for update;
  if m.id is null or m.tournament_id <> r.link_tournament or (r.link_court is not null and m.court is distinct from r.link_court) then
    return jsonb_build_object('error', 'This match isn''t on your court. Ask the organiser.');
  end if;
  if m.status = 'void' then return jsonb_build_object('error', 'The organiser cancelled this match.'); end if;
  if p_revision is not null and p_revision is distinct from m.revision then
    -- The same score again (the pad's earlier save arrived but its answer was lost): nothing to overwrite, so it's fine.
    if m.games = p_games and m.status = p_status and m.winner is not distinct from new_winner then
      return jsonb_build_object('ok', true, 'revision', m.revision);
    end if;
    return jsonb_build_object('error', 'The desk changed this score.', 'code', 'stale_score',
      'revision', m.revision, 'games', m.games, 'status', m.status, 'winner', m.winner);
  end if;
  if m.status = 'done' and p_status = 'live' then return jsonb_build_object('error', 'This match is already finished.'); end if;
  if p_status not in ('live', 'done') then return jsonb_build_object('error', 'Unknown match status'); end if;
  if p_status = 'done' and (p_winner is null or p_winner not in ('A', 'B')) then return jsonb_build_object('error', 'A finished match needs a winner'); end if;
  problem := public.score_problem(p_games);
  if problem is not null then return jsonb_build_object('error', problem); end if;
  update public.club_matches set games = p_games, status = p_status, winner = new_winner,
    played_on = coalesce(p_played_on, played_on), updated_at = now(), updated_by = null
    where id = p_match
    returning revision into rev;
  return jsonb_build_object('ok', true, 'revision', rev);
end $$;
revoke execute on function public.scorer_save(text, text, uuid, jsonb, text, text, date, integer) from public;
grant execute on function public.scorer_save(text, text, uuid, jsonb, text, text, date, integer) to anon, authenticated;

-- What a referee sees: as before, plus each match's revision (what the pad's next save is based on).
create or replace function public.scorer_open(p_token text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select * into r from public.scorer_check(p_token, p_pin);
  if r.err is not null then return jsonb_build_object('error', r.err); end if;
  return (select jsonb_build_object(
    'court', r.link_court, 'label', r.link_label,
    'tournament', jsonb_build_object('name', t.name, 'start_date', t.start_date, 'start_time', t.start_time, 'slot_minutes', t.slot_minutes, 'courts', t.courts, 'status', t.status),
    'club', c.name,
    'matches', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'stage', m.stage, 'pool', m.pool, 'round', m.round, 'slot', m.slot, 'court', m.court,
        'division', d.name, 'format', m.format, 'games', m.games, 'status', m.status, 'winner', m.winner, 'played_on', m.played_on,
        'revision', m.revision,
        'names_a', (select jsonb_agg(p.name order by array_position(m.side_a, p.id)) from public.club_players p where p.id = any (m.side_a)),
        'names_b', (select jsonb_agg(p.name order by array_position(m.side_b, p.id)) from public.club_players p where p.id = any (m.side_b)))
      order by m.slot nulls last, m.court)
      from public.club_matches m left join public.divisions d on d.id = m.division_id
      where m.tournament_id = r.link_tournament and m.status <> 'void' and (r.link_court is null or m.court = r.link_court)), '[]'::jsonb))
    from public.tournaments t join public.clubs c on c.id = t.club_id where t.id = r.link_tournament);
end $$;

-- Live pushes carry the revision too, so a screen that applies a push knows what the next save is based on.
create or replace function public.live_score_broadcast() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  slug text;
  payload jsonb;
begin
  if tg_op = 'UPDATE' then
    if not (row(new.games, new.status, new.winner, new.court, new.slot, new.entry_a, new.entry_b)
      is distinct from row(old.games, old.status, old.winner, old.court, old.slot, old.entry_a, old.entry_b)) then
      return null;
    end if;
  end if;

  select t.public_slug into slug from public.tournaments t
    where t.id = new.tournament_id and t.is_public and t.approval = 'approved' and t.public_slug is not null;
  if slug is null then return null; end if;

  begin
    if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
      payload := jsonb_build_object(
        'id', new.id, 'court', new.court, 'slot', new.slot, 'status', new.status,
        'winner', new.winner, 'entryA', new.entry_a, 'entryB', new.entry_b, 'revision', new.revision,
        'games', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'a', g -> 'a', 'b', g -> 'b', 'rallies', g -> 'rallies', 'serve', g -> 'serve', 'mode', g -> 'mode'
        ))), '[]'::jsonb) from jsonb_array_elements(new.games) g),
        'at', extract(epoch from clock_timestamp()) * 1000
      );
      execute 'select realtime.send($1, $2, $3, $4)' using payload, 'score', 'live:' || slug, false;
    end if;
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function public.live_score_broadcast() from public, anon, authenticated;

notify pgrst, 'reload schema';
