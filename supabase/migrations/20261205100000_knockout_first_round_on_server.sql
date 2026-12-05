-- The first knockout round (e.g. quarter-finals) appears as soon as the last pool match of an event finishes, whoever scored it
-- (Vineeth, 5 Dec 2026). Before this it was only made when an organiser or desk screen was open. Later rounds have been made on
-- the server since 20261130190000. Same rules as the app (plan.ts knockoutMatchesToAdd / poolQualifiers, engine.ts standings,
-- crossPoolOrder, crossoverPairs, firstKnockoutPairs, scheduleSlots): top `advance` of each pool, plus the best `extra`
-- next-placed entries across pools; crossover pairs when the pools fit, else a seeded bracket that keeps same-pool pairs apart
-- in the first round where it can. club_matches_one_ko drops a second copy, so a staff screen adding the round too is harmless.
-- A problem here never blocks a score from saving: it raises a warning and the staff screens still make the round as before.

-- One match's result, exactly as engine.ts matchResult: points from every game; a game counts once it is over.
create or replace function public.ko_match_result(p_games jsonb, p_format jsonb, out winner text, out pts_a int, out pts_b int)
language plpgsql immutable set search_path = '' as $$
declare g jsonb; a int; b int; ga int := 0; gb int := 0; to_ int; golden boolean; need int;
begin
  pts_a := 0; pts_b := 0;
  to_ := coalesce((p_format ->> 'pointsTo')::int, 11);
  golden := coalesce((p_format ->> 'golden')::boolean, false);
  need := ceil(coalesce((p_format ->> 'bestOf')::numeric, 1) / 2);
  for g in select * from jsonb_array_elements(coalesce(p_games, '[]'::jsonb)) loop
    a := coalesce((g ->> 'a')::int, 0); b := coalesce((g ->> 'b')::int, 0);
    pts_a := pts_a + a; pts_b := pts_b + b;
    if (golden and greatest(a, b) >= to_) or (not golden and greatest(a, b) >= to_ and abs(a - b) >= 2) then
      if a > b then ga := ga + 1; else gb := gb + 1; end if;
    end if;
  end loop;
  winner := case when ga >= need then 'A' when gb >= need then 'B' end;
end $$;

-- Finished pool matches between two of the given entries, with their result.
create or replace function public.ko_pool_results(p_division uuid, p_ids uuid[])
returns table (entry_a uuid, entry_b uuid, winner text, pts_a int, pts_b int)
language sql stable set search_path = '' as $$
  select m.entry_a, m.entry_b, r.winner, r.pts_a, r.pts_b
  from public.club_matches m, public.ko_match_result(m.games, m.format) r
  where m.division_id = p_division and m.stage = 'pool' and m.status = 'done'
    and m.entry_a = any(p_ids) and m.entry_b = any(p_ids)
$$;

-- Wins over the others in a tied group (head-to-head).
create or replace function public.ko_h2h_wins(p_division uuid, p_pool uuid[], p_id uuid, p_group uuid[])
returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.ko_pool_results(p_division, p_pool) r
  where (r.entry_a = p_id and r.entry_b = any(p_group) and r.winner = 'A')
     or (r.entry_b = p_id and r.entry_a = any(p_group) and r.winner = 'B')
$$;

-- A pool's table rows: played, wins, points for and against, seed (99 when none), as engine.ts standings counts them.
create or replace function public.ko_pool_rows(p_division uuid, p_pool uuid[])
returns table (entry_id uuid, played int, wins int, pf int, pa int, diff int, seed int)
language sql stable set search_path = '' as $$
  with r as (select * from public.ko_pool_results(p_division, p_pool) x where x.winner is not null),
  per as (
    select r.entry_a id, 1 p, (r.winner = 'A')::int w, r.pts_a f, r.pts_b a from r
    union all select r.entry_b, 1, (r.winner = 'B')::int, r.pts_b, r.pts_a from r)
  select e.id, coalesce(sum(per.p), 0)::int, coalesce(sum(per.w), 0)::int, coalesce(sum(per.f), 0)::int, coalesce(sum(per.a), 0)::int,
    (coalesce(sum(per.f), 0) - coalesce(sum(per.a), 0))::int, coalesce(e.seed, 99)
  from public.entries e left join per on per.id = e.id
  where e.id = any(p_pool)
  group by e.id, e.seed
$$;

-- Orders a group level on the earlier criteria: head-to-head among them (again within any smaller tie), then
-- p_mode 'h2h': points difference, points scored, seed; p_mode 'diff' (diff already used): seed.
create or replace function public.ko_rank_tied(p_division uuid, p_pool uuid[], p_tied uuid[], p_mode text)
returns uuid[] language plpgsql stable set search_path = '' as $$
declare lv int; levels int[]; res uuid[] := '{}';
begin
  if cardinality(p_tied) < 2 then return p_tied; end if;
  select array_agg(distinct public.ko_h2h_wins(p_division, p_pool, t, p_tied) order by public.ko_h2h_wins(p_division, p_pool, t, p_tied) desc)
    into levels from unnest(p_tied) t;
  if cardinality(levels) = 1 then
    if p_mode = 'diff' then
      return (select array_agg(r.entry_id order by r.seed, array_position(p_tied, r.entry_id))
        from public.ko_pool_rows(p_division, p_pool) r where r.entry_id = any(p_tied));
    end if;
    return (select array_agg(r.entry_id order by r.diff desc, r.pf desc, r.seed, array_position(p_tied, r.entry_id))
      from public.ko_pool_rows(p_division, p_pool) r where r.entry_id = any(p_tied));
  end if;
  foreach lv in array levels loop
    res := res || public.ko_rank_tied(p_division, p_pool,
      array(select t from unnest(p_tied) with ordinality u(t, o) where public.ko_h2h_wins(p_division, p_pool, t, p_tied) = lv order by o), p_mode);
  end loop;
  return res;
end $$;

-- A pool's finishing order (engine.ts standings).
create or replace function public.ko_pool_order(p_division uuid, p_pool uuid[], p_diff_first boolean)
returns uuid[] language plpgsql stable set search_path = '' as $$
declare k record; res uuid[] := '{}';
begin
  if p_diff_first then
    -- Most wins, then points difference, then points scored; then head-to-head among those still level, then seed.
    for k in select array_agg(r.entry_id order by array_position(p_pool, r.entry_id)) ids
             from public.ko_pool_rows(p_division, p_pool) r group by r.wins, r.diff, r.pf order by r.wins desc, r.diff desc, r.pf desc loop
      res := res || public.ko_rank_tied(p_division, p_pool, k.ids, 'diff');
    end loop;
  else
    -- Most wins; then head-to-head among the tied; then points difference, points scored, seed.
    for k in select array_agg(r.entry_id order by array_position(p_pool, r.entry_id)) ids
             from public.ko_pool_rows(p_division, p_pool) r group by r.wins order by r.wins desc loop
      res := res || public.ko_rank_tied(p_division, p_pool, k.ids, 'h2h');
    end loop;
  end if;
  return res;
end $$;

-- Builds the first knockout round of a division if every pool match is finished and no knockout exists yet. Returns how many
-- matches it added (0 when it is not time yet or the shape doesn't fit).
create or replace function public.knockout_first_round_build(p_division uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions; t public.tournaments;
  extra int; diff_first boolean; chart_four boolean;
  p int; ids uuid[]; ord uuid[]; i int; j int; n int; per numeric;
  q_entry uuid[] := '{}'; q_pool int[] := '{}'; q_place int[] := '{}'; q_rank int[] := '{}';
  ru_entry uuid[] := '{}'; ru_pool int[] := '{}';
  total int; ko_stage text; pools int[]; pa int[] := '{}'; pb int[] := '{}';
  seeded int[]; bo int[]; m int; x int; y int;
  fmt jsonb; last_slot int; cur_slot int; cur_court int; left_ int[]; busy uuid[]; prev uuid[]; players uuid[]; k int; guard int := 0;
  pick uuid; new_slot int[]; new_court int[];
begin
  perform pg_advisory_xact_lock(hashtextextended(p_division::text, 7));
  select * into d from public.divisions where id = p_division;
  if d.id is null or coalesce(d.advance, 0) = 0 or d.format ->> 'shape' = 'ko' then return 0; end if;
  if exists (select 1 from public.club_matches where division_id = p_division and stage <> 'pool' and status <> 'void') then return 0; end if;
  if not exists (select 1 from public.club_matches where division_id = p_division and stage = 'pool')
     or exists (select 1 from public.club_matches where division_id = p_division and stage = 'pool' and status not in ('done', 'void')) then
    return 0;
  end if;
  select * into t from public.tournaments where id = d.tournament_id;
  extra := coalesce((d.format ->> 'extra')::int, 0);
  chart_four := d.id in ('2148d66b-f037-4026-8c88-578ba391ef75', '3d5f2301-2523-477a-8385-994781085a36');
  diff_first := chart_four or d.format ->> 'tieBreak' = 'diff';

  -- Who goes through (plan.ts poolQualifiers).
  for p in 1 .. d.pools loop
    ids := array(select e.id from public.entries e where e.division_id = p_division and e.status is distinct from 'withdrawn'
                 and coalesce(e.pool, 1) = p order by e.seed nulls last, e.id);
    if cardinality(ids) = 0 then continue; end if;
    ord := public.ko_pool_order(p_division, ids, diff_first);
    for i in 1 .. least(d.advance, cardinality(ord)) loop
      q_entry := q_entry || ord[i]; q_pool := q_pool || p; q_place := q_place || i;
    end loop;
    if extra > 0 and cardinality(ord) > d.advance then ru_entry := ru_entry || ord[d.advance + 1]; ru_pool := ru_pool || p; end if;
  end loop;
  if extra > 0 then
    -- Best next-placed across pools (crossPoolOrder): per match played, share won, then points difference, then points scored, then seed.
    for k in 1 .. least(extra, cardinality(ru_entry)) loop
      select r.entry_id into pick from (
        select x.*, array_position(ru_entry, x.entry_id) o from unnest(ru_pool) with ordinality u(pl, ix),
          lateral public.ko_pool_rows(p_division, array(select e.id from public.entries e where e.division_id = p_division
            and e.status is distinct from 'withdrawn' and coalesce(e.pool, 1) = u.pl)) x
        where x.entry_id = ru_entry[u.ix]) r
      order by case when r.played > 0 then r.wins::numeric / r.played else 0 end desc,
               case when r.played > 0 then r.diff::numeric / r.played else 0 end desc,
               case when r.played > 0 then r.pf::numeric / r.played else 0 end desc, r.seed, r.o
      offset k - 1 limit 1;
      q_entry := q_entry || pick;
      q_pool := q_pool || ru_pool[array_position(ru_entry, pick)];
      q_place := q_place || (d.advance + 1);
    end loop;
  end if;
  total := cardinality(q_entry);
  if total not in (2, 4, 8, 16) then return 0; end if;
  ko_stage := case when total >= 16 then 'r16' when total >= 8 then 'qf' when total >= 4 then 'sf' else 'final' end;

  -- Seeding order within each place across pools (crossPoolOrder again).
  q_rank := array_fill(0, array[total]);
  for p in select distinct u from unnest(q_place) u loop
    i := 0;
    for k in
      select r.ix from (
        select u.ix, x.* from unnest(q_entry, q_pool, q_place) with ordinality u(eid, pl, place, ix),
          lateral public.ko_pool_rows(p_division, array(select e.id from public.entries e where e.division_id = p_division
            and e.status is distinct from 'withdrawn' and coalesce(e.pool, 1) = u.pl)) x
        where x.entry_id = u.eid and u.place = p) r
      order by case when r.played > 0 then r.wins::numeric / r.played else 0 end desc,
               case when r.played > 0 then r.diff::numeric / r.played else 0 end desc,
               case when r.played > 0 then r.pf::numeric / r.played else 0 end desc, r.seed, r.ix
    loop
      q_rank[k] := i; i := i + 1;
    end loop;
  end loop;

  -- Crossover pairs when the pools fit (engine.ts crossoverPairs); indexes into q_*.
  pools := array(select distinct u from unnest(q_pool) u order by u);
  n := cardinality(pools); per := total::numeric / n;
  if n = 2 and per = 4 then
    pa := array[public.ko_q(q_pool, q_place, pools[1], 1), public.ko_q(q_pool, q_place, pools[1], 4), public.ko_q(q_pool, q_place, pools[1], 2), public.ko_q(q_pool, q_place, pools[1], 3)];
    pb := array[public.ko_q(q_pool, q_place, pools[2], 4), public.ko_q(q_pool, q_place, pools[2], 1), public.ko_q(q_pool, q_place, pools[2], 3), public.ko_q(q_pool, q_place, pools[2], 2)];
  elsif chart_four and n = 4 and per = 2 then
    pa := array[public.ko_q(q_pool, q_place, pools[1], 1), public.ko_q(q_pool, q_place, pools[1], 2), public.ko_q(q_pool, q_place, pools[2], 1), public.ko_q(q_pool, q_place, pools[3], 1)];
    pb := array[public.ko_q(q_pool, q_place, pools[4], 2), public.ko_q(q_pool, q_place, pools[4], 1), public.ko_q(q_pool, q_place, pools[3], 2), public.ko_q(q_pool, q_place, pools[2], 2)];
  elsif n in (2, 4, 8) and per = 2 then
    for i in 1 .. n loop pa := pa || public.ko_q(q_pool, q_place, pools[i], 1); pb := pb || public.ko_q(q_pool, q_place, pools[n + 1 - i], 2); end loop;
  elsif n in (2, 4, 8) and per = 1 then
    for i in 1 .. n / 2 loop pa := pa || public.ko_q(q_pool, q_place, pools[i], 1); pb := pb || public.ko_q(q_pool, q_place, pools[n + 1 - i], 1); end loop;
  end if;
  if cardinality(pa) = 0 or array_position(pa, null) is not null or array_position(pb, null) is not null then
    -- Seeded bracket (firstKnockoutPairs): by place, then the cross-pool order; standard bracket order.
    pa := '{}'; pb := '{}';
    seeded := array(select u.ix from unnest(q_place, q_rank) with ordinality u(place, rk, ix) order by u.place, u.rk, u.ix);
    bo := array[1, 2];
    while cardinality(bo) < total loop
      m := cardinality(bo) * 2;
      bo := array(select v from unnest(bo) with ordinality u(s, o), lateral (values (u.s, 1), (m + 1 - u.s, 2)) z(v, w) order by u.o, z.w);
    end loop;
    for i in 0 .. total / 2 - 1 loop pa := pa || seeded[bo[2 * i + 1]]; pb := pb || seeded[bo[2 * i + 2]]; end loop;
    -- Avoid same-pool first-round matches by swapping the lower-placed opponents.
    for i in 1 .. cardinality(pa) loop
      if q_pool[pa[i]] <> q_pool[pb[i]] then continue; end if;
      for j in 1 .. cardinality(pa) loop
        if j = i then continue; end if;
        x := pb[i]; y := pb[j];
        if q_place[x] = q_place[y] and q_pool[pa[i]] <> q_pool[y] and q_pool[pa[j]] <> q_pool[x] then
          pb[i] := y; pb[j] := x; exit;
        end if;
      end loop;
    end loop;
  end if;

  -- Courts and times after the last slot used (engine.ts scheduleSlots): nobody twice in a slot, and where possible not two slots running.
  fmt := case when d.format ? 'pool' then coalesce(d.format -> 'stages' -> ko_stage, d.format -> 'ko', d.format -> 'pool') else d.format end;
  select coalesce(max(cm.slot), -1) into last_slot from public.club_matches cm where cm.tournament_id = d.tournament_id and cm.status <> 'void';
  n := cardinality(pa);
  new_slot := array_fill(null::int, array[n]); new_court := array_fill(null::int, array[n]);
  left_ := array(select generate_series(1, n));
  cur_slot := last_slot + 1;
  while cardinality(left_) > 0 and guard < 10000 loop
    guard := guard + 1;
    busy := array(select unnest(cm.side_a || cm.side_b) from public.club_matches cm where cm.tournament_id = d.tournament_id and cm.slot = cur_slot)
      || array(select unnest(e.player_ids) from unnest(new_slot, pa, pb) u(s, a, b), public.entries e where u.s = cur_slot and e.id in (q_entry[u.a], q_entry[u.b]));
    prev := array(select unnest(cm.side_a || cm.side_b) from public.club_matches cm where cm.tournament_id = d.tournament_id and cm.slot = cur_slot - 1)
      || array(select unnest(e.player_ids) from unnest(new_slot, pa, pb) u(s, a, b), public.entries e where u.s = cur_slot - 1 and e.id in (q_entry[u.a], q_entry[u.b]));
    select coalesce(max(cm.court), 0) into cur_court from public.club_matches cm where cm.tournament_id = d.tournament_id and cm.slot = cur_slot;
    for k in 0 .. 1 loop
      i := 1;
      while i <= cardinality(left_) and cur_court < coalesce(t.courts, 1) loop
        players := array(select unnest(e.player_ids) from public.entries e where e.id in (q_entry[pa[left_[i]]], q_entry[pb[left_[i]]]));
        if players && busy or (k = 0 and players && prev) then i := i + 1; continue; end if;
        cur_court := cur_court + 1;
        new_slot[left_[i]] := cur_slot; new_court[left_[i]] := cur_court;
        busy := busy || players;
        left_ := left_[1:i - 1] || left_[i + 1:];
      end loop;
    end loop;
    cur_slot := cur_slot + 1;
  end loop;

  for i in 1 .. n loop
    insert into public.club_matches (id, club_id, tournament_id, division_id, stage, round, bracket_pos, slot, court, entry_a, entry_b,
        side_a, side_b, format, games, status, played_on)
      values (gen_random_uuid(), d.club_id, d.tournament_id, d.id, ko_stage, 1, i - 1, new_slot[i], new_court[i], q_entry[pa[i]], q_entry[pb[i]],
        (select e.player_ids from public.entries e where e.id = q_entry[pa[i]]), (select e.player_ids from public.entries e where e.id = q_entry[pb[i]]),
        fmt, '[]'::jsonb, 'scheduled', t.start_date);
  end loop;
  return n;
end $$;

-- The qualifier index for a pool and place (null when missing).
create or replace function public.ko_q(p_pools int[], p_places int[], p_pool int, p_place int) returns int
language sql immutable set search_path = '' as $$
  select min(u.ix)::int from unnest(p_pools, p_places) with ordinality u(pl, place, ix) where u.pl = p_pool and u.place = p_place
$$;

create or replace function public.knockout_first_round() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stage <> 'pool' or new.division_id is null or new.status not in ('done', 'void') or old.status = new.status then return null; end if;
  begin
    perform public.knockout_first_round_build(new.division_id);
  exception when others then
    raise warning 'knockout_first_round: % (%)', sqlerrm, new.division_id;
  end;
  return null;
end $$;

revoke all on function public.ko_match_result(jsonb, jsonb), public.ko_pool_results(uuid, uuid[]), public.ko_h2h_wins(uuid, uuid[], uuid, uuid[]),
  public.ko_pool_rows(uuid, uuid[]), public.ko_rank_tied(uuid, uuid[], uuid[], text), public.ko_pool_order(uuid, uuid[], boolean),
  public.knockout_first_round_build(uuid), public.ko_q(int[], int[], int, int), public.knockout_first_round()
  from public, anon, authenticated;

drop trigger if exists club_matches_knockout_first_round on public.club_matches;
create trigger club_matches_knockout_first_round after update of status on public.club_matches
  for each row execute function public.knockout_first_round();
