-- RQ-03. Keep the complete before/after settings, including after an event is removed.
create table public.format_changes (
  id bigint generated always as identity primary key,
  actor uuid not null,
  at timestamptz not null default now(),
  club_id uuid not null,
  division_id uuid not null,
  old_format jsonb not null,
  new_format jsonb not null
);
create index format_changes_division_idx on public.format_changes (division_id);
alter table public.format_changes enable row level security;
revoke all on public.format_changes from public, anon, authenticated;
grant select on public.format_changes to authenticated;
create policy "Staff and RallyQ admins read format changes"
  on public.format_changes for select to authenticated
  using (public.is_staff(club_id) or (select public.is_platform_admin()));

create function public.valid_division_match_format(f jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(f) = 'object'
    and f -> 'pointsTo' in ('11'::jsonb, '15'::jsonb, '21'::jsonb)
    and f -> 'bestOf' in ('1'::jsonb, '3'::jsonb)
    and jsonb_typeof(f -> 'golden') = 'boolean'
    and f -> 'scoring' in ('"sideout"'::jsonb, '"rally"'::jsonb), false)
$$;

create function public.division_stage_format(f jsonb, stage text) returns jsonb
language sql immutable set search_path = '' as $$
  select case when not f ? 'pool' then f
    when stage in ('pool', 'friendly') then f -> 'pool'
    else coalesce(f -> 'stages' -> stage, f -> 'ko', f -> 'pool') end
$$;

create function public.normalized_division_match_format(f jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('pointsTo', f -> 'pointsTo', 'bestOf', f -> 'bestOf',
    'golden', coalesce(f -> 'golden', 'false'::jsonb), 'scoring', coalesce(f -> 'scoring', '"sideout"'::jsonb))
$$;

revoke all on function public.valid_division_match_format(jsonb),
  public.division_stage_format(jsonb, text), public.normalized_division_match_format(jsonb)
  from public, anon, authenticated;

create function public.division_set_format(p_division uuid, p_format jsonb, p_override boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
  actor_id uuid := auth.uid();
  admin boolean := public.is_platform_admin();
  override_lock boolean := coalesce(p_override, false);
  stages text[] := array['pool', 'r32', 'r16', 'qf', 'sf', 'final'];
  locked text[] := '{}';
  changed text[] := '{}';
  stage_key text;
  stage_format jsonb;
  round_formats jsonb := '{}'::jsonb;
  next_format jsonb;
  previous_round_formats jsonb;
  previous_tie text;
  next_tie text;
  updated_matches integer := 0;
begin
  select * into d from public.divisions where id = p_division;
  if actor_id is null or d.id is null or not (admin or public.is_staff(d.club_id)) then
    raise exception 'Only the organiser or a RallyQ admin can change formats' using errcode = '42501';
  end if;
  if override_lock and not admin then
    raise exception 'Only RallyQ admins can override a lock' using errcode = '42501';
  end if;

  if jsonb_typeof(p_format) is distinct from 'object'
     or p_format - array['pool', 'ko', 'stages', 'tieBreak', 'shape', 'extra'] <> '{}'::jsonb
     or not public.valid_division_match_format(p_format -> 'pool')
     or not public.valid_division_match_format(p_format -> 'ko')
     or (p_format ? 'tieBreak' and p_format -> 'tieBreak' not in ('"diff"'::jsonb, '"h2h"'::jsonb))
     or (p_format ? 'stages' and jsonb_typeof(p_format -> 'stages') <> 'object') then
    raise exception 'Choose a valid match format' using errcode = '22023';
  end if;
  for stage_key, stage_format in select key, value from jsonb_each(coalesce(p_format -> 'stages', '{}'::jsonb)) loop
    if stage_key = 'pool' or not stage_key = any(stages) or not public.valid_division_match_format(stage_format) then
      raise exception 'Choose a valid match format' using errcode = '22023';
    end if;
    round_formats := round_formats || jsonb_build_object(stage_key, public.normalized_division_match_format(stage_format));
  end loop;

  -- Serialize against score writes and knockout inserts so neither can slip between the lock check and the update.
  lock table public.club_matches in share row exclusive mode;
  select * into d from public.divisions where id = p_division for update;
  if d.id is null or not (admin or public.is_staff(d.club_id)) then
    raise exception 'Only the organiser or a RallyQ admin can change formats' using errcode = '42501';
  end if;

  -- Older events have no tie-break key. Two historical divisions used points difference.
  previous_tie := coalesce(d.format ->> 'tieBreak', case when d.id in (
    '2148d66b-f037-4026-8c88-578ba391ef75', '3d5f2301-2523-477a-8385-994781085a36'
  ) then 'diff' else 'h2h' end);
  next_tie := coalesce(p_format ->> 'tieBreak', previous_tie);
  next_format := jsonb_build_object(
    'pool', public.normalized_division_match_format(p_format -> 'pool'),
    'ko', public.normalized_division_match_format(p_format -> 'ko'),
    'tieBreak', next_tie
  );
  if round_formats <> '{}'::jsonb then next_format := next_format || jsonb_build_object('stages', round_formats); end if;
  if d.format ? 'shape' then next_format := next_format || jsonb_build_object('shape', d.format -> 'shape'); end if;
  if d.format ? 'extra' then next_format := next_format || jsonb_build_object('extra', d.format -> 'extra'); end if;

  foreach stage_key in array stages loop
    if exists (select 1 from public.club_matches m where m.division_id = d.id and m.stage = stage_key
      and (m.status in ('live', 'done') or m.games <> '[]'::jsonb)) then
      locked := array_append(locked, stage_key);
    end if;
    if public.normalized_division_match_format(public.division_stage_format(d.format, stage_key))
          is distinct from public.division_stage_format(next_format, stage_key) then
      changed := array_append(changed, stage_key);
    end if;
  end loop;
  if exists (select 1 from public.club_matches where division_id = d.id and stage = any(stages[2:])) then
    locked := array_append(locked, 'tieBreak');
  end if;

  if not override_lock then
    if previous_tie <> next_tie and 'tieBreak' = any(locked) then
      raise exception 'The tie-break is locked because knockouts have been drawn' using errcode = '55000';
    end if;
    if changed && locked then
      raise exception 'Locked: this round has started' using errcode = '55000';
    end if;
  end if;

  select coalesce(jsonb_object_agg(key, public.normalized_division_match_format(value)), '{}'::jsonb)
    into previous_round_formats from jsonb_each(coalesce(nullif(d.format -> 'stages', 'null'::jsonb), '{}'::jsonb));
  if cardinality(changed) > 0 or previous_tie <> next_tie
     or previous_round_formats <> round_formats
     or public.normalized_division_match_format(public.division_stage_format(d.format, 'pool')) <> next_format -> 'pool'
     or public.normalized_division_match_format(coalesce(d.format -> 'ko', public.division_stage_format(d.format, 'pool'))) <> next_format -> 'ko' then
    update public.divisions set format = next_format where id = d.id;
    update public.club_matches m
      set format = public.division_stage_format(next_format, m.stage), updated_by = actor_id, updated_at = now()
      where m.division_id = d.id and m.stage = any(changed) and m.status = 'scheduled' and m.games = '[]'::jsonb;
    get diagnostics updated_matches = row_count;
    insert into public.format_changes (actor, club_id, division_id, old_format, new_format)
      values (actor_id, d.club_id, d.id, d.format, next_format);
  end if;
  return jsonb_build_object('updated_matches', updated_matches, 'locked_stages', locked);
end $$;

revoke all on function public.division_set_format(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.division_set_format(uuid, jsonb, boolean) to authenticated;

-- The original draw can still set up the division. Subsequent browser edits go through the audited RPC.
create function public.guard_division_format_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.format is distinct from new.format
     and (exists (select 1 from public.tournaments where id = old.tournament_id and drawn_at is not null)
       or exists (select 1 from public.club_matches where division_id = old.id)) then
    raise exception 'Change match formats from the Formats card' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger divisions_guard_format_edit before update of format on public.divisions
  for each row execute function public.guard_division_format_edit();

create function public.guard_match_format_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.division_id is not null and old.format is distinct from new.format then
    raise exception 'Change match formats from the Formats card' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger club_matches_guard_format_edit before update of format on public.club_matches
  for each row execute function public.guard_match_format_edit();

-- A draw may have been planned before a format edit. Use the saved rules when its unplayed matches arrive.
create function public.use_saved_division_match_format() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.division_id is not null and new.status = 'scheduled' and new.games = '[]'::jsonb
     and exists (select 1 from public.format_changes where division_id = new.division_id) then
    select public.division_stage_format(d.format, new.stage) into new.format
      from public.divisions d where d.id = new.division_id;
  end if;
  return new;
end $$;
create trigger club_matches_saved_division_format before insert on public.club_matches
  for each row execute function public.use_saved_division_match_format();

revoke all on function public.guard_division_format_edit(), public.guard_match_format_edit(),
  public.use_saved_division_match_format() from public, anon, authenticated;

-- Live and past results use the rules under which each match was scored.
create or replace function public.public_tournament(slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when t.id is null then null else jsonb_build_object(
    'name', t.name, 'start_date', t.start_date, 'start_time', t.start_time, 'slot_minutes', t.slot_minutes, 'status', t.status, 'club', c.name,
    'divisions', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'kind', d.kind, 'pools', d.pools, 'advance', d.advance, 'format', d.format) order by d.sort) from public.divisions d where d.tournament_id = t.id), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'division_id', e.division_id, 'seed', e.seed, 'pool', e.pool, 'status', e.status,
        'names', (select jsonb_agg(p.name order by array_position(e.player_ids, p.id)) from public.club_players p where p.id = any (e.player_ids)),
        'duprs', (select jsonb_agg(case when d.kind = 'singles' then p.dupr_singles else p.dupr_doubles end order by array_position(e.player_ids, p.id))
          from public.club_players p where p.id = any (e.player_ids))))
      from public.entries e join public.divisions d on d.id = e.division_id where d.tournament_id = t.id), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'division_id', m.division_id, 'stage', m.stage, 'pool', m.pool, 'round', m.round,
        'bracket_pos', m.bracket_pos, 'slot', m.slot, 'court', m.court, 'entry_a', m.entry_a, 'entry_b', m.entry_b,
        'format', m.format, 'games', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('a', g -> 'a', 'b', g -> 'b', 'rallies', g -> 'rallies', 'serve', g -> 'serve', 'mode', g -> 'mode'))), '[]'::jsonb) from jsonb_array_elements(m.games) g),
        'status', m.status, 'winner', m.winner))
      from public.club_matches m where m.tournament_id = t.id and m.status <> 'void'), '[]'::jsonb))
  end
  from public.tournaments t join public.clubs c on c.id = t.club_id
  where t.public_slug = slug and t.is_public and t.approval = 'approved'
$$;

create or replace function public.public_tournament_rev(slug text) returns text
language sql stable security definer set search_path = '' as $$
  select md5(t.status || t.name || '|' ||
    coalesce((select string_agg(concat_ws(',', m.id, m.status, m.winner, m.court, m.slot, m.entry_a, m.entry_b, m.games::text, m.format::text), ';' order by m.id)
      from public.club_matches m where m.tournament_id = t.id), '') || '|' ||
    coalesce((select string_agg(e.id::text || e.status, ',' order by e.id)
      from public.entries e join public.divisions d on d.id = e.division_id where d.tournament_id = t.id), '') || '|' ||
    coalesce((select string_agg(d.format::text, ',' order by d.id)
      from public.divisions d where d.tournament_id = t.id), ''))
  from public.tournaments t
  where t.public_slug = slug and t.is_public and t.approval = 'approved'
$$;
