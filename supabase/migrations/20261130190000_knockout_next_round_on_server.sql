-- The next knockout round appears as soon as both feeder matches are finished, whoever scored them (Vineeth, 30 Nov 2026).
-- Before this, later rounds were only made when an organiser or desk screen was open, so a referee finishing a quarter-final
-- on a court link left the semi-final missing. Same rule as the app (plan.ts laterRounds / engine nextRoundPairs): winners of
-- bracket positions 2k and 2k+1 meet at position k in the next round. club_matches_one_ko already drops a second copy of
-- the same knockout match, so the app adding it too is harmless.

create or replace function public.knockout_next_round() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sib public.club_matches;
  ev public.club_matches;
  od public.club_matches;
  d public.divisions;
  nxt text;
  wa uuid;
  wb uuid;
  fmt jsonb;
begin
  if new.status <> 'done' or old.status = 'done' or new.division_id is null or new.bracket_pos is null
     or new.stage not in ('r32', 'r16', 'qf', 'sf') or new.winner not in ('A', 'B') then
    return null;
  end if;
  nxt := case new.stage when 'r32' then 'r16' when 'r16' then 'qf' when 'qf' then 'sf' else 'final' end;
  select * into sib from public.club_matches m
    where m.division_id = new.division_id and m.stage = new.stage and coalesce(m.round, 1) = coalesce(new.round, 1)
      and m.bracket_pos = (new.bracket_pos # 1) and m.status <> 'void' and m.id <> new.id
    limit 1;
  if sib.id is null or sib.status <> 'done' or sib.winner not in ('A', 'B') then return null; end if;
  if new.bracket_pos % 2 = 0 then ev := new; od := sib; else ev := sib; od := new; end if;
  wa := case ev.winner when 'A' then ev.entry_a else ev.entry_b end;
  wb := case od.winner when 'A' then od.entry_a else od.entry_b end;
  if wa is null or wb is null then return null; end if;
  select * into d from public.divisions where id = new.division_id;
  -- The round's own format, else the knockout default (older events keep one format for everything).
  fmt := case when d.format ? 'pool' then coalesce(d.format -> 'stages' -> nxt, d.format -> 'ko', d.format -> 'pool') else d.format end;
  insert into public.club_matches (id, club_id, tournament_id, division_id, stage, round, bracket_pos, slot, court, entry_a, entry_b,
      side_a, side_b, format, games, status, played_on)
    values (gen_random_uuid(), new.club_id, new.tournament_id, new.division_id, nxt, coalesce(new.round, 1) + 1, new.bracket_pos / 2,
      coalesce((select max(x.slot) from public.club_matches x where x.tournament_id = new.tournament_id and x.status <> 'void'), 0) + 1, coalesce(new.court, ev.court, od.court), wa, wb,
      (select e.player_ids from public.entries e where e.id = wa), (select e.player_ids from public.entries e where e.id = wb),
      fmt, '[]'::jsonb, 'scheduled', new.played_on);
  return null;
end $$;
revoke all on function public.knockout_next_round() from public, anon, authenticated;

drop trigger if exists club_matches_knockout_next_round on public.club_matches;
create trigger club_matches_knockout_next_round after update of status on public.club_matches
  for each row execute function public.knockout_next_round();
