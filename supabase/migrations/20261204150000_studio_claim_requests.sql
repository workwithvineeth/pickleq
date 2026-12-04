-- Players who have no entry email on file (most of them) can ask RallyQ to verify a claim.
-- A request never links anything by itself: a RallyQ platform admin approves or rejects it, and only an
-- approval links the profile's original roster record to the requesting (signed-in, email-verified) account.

create table if not exists studio_private.claim_requests (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.player_studio_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  name text not null check (char_length(name) between 1 and 60),
  dupr_id text check (dupr_id is null or dupr_id ~ '^[A-Z0-9-]{3,20}$'),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_reason text
);
create unique index if not exists claim_requests_one_pending on studio_private.claim_requests(profile_id, user_id) where status = 'pending';
create index if not exists claim_requests_pending on studio_private.claim_requests(created_at) where status = 'pending';
create index if not exists claim_requests_user on studio_private.claim_requests(user_id);
alter table studio_private.claim_requests enable row level security;
revoke all on studio_private.claim_requests from public, anon, authenticated;

-- Player: ask RallyQ to verify this profile is mine.
create or replace function public.studio_request_claim(p_profile uuid, p_name text, p_dupr text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  s public.player_studio_profiles;
  anchor public.club_players;
  key text := nullif(upper(regexp_replace(coalesce(p_dupr,''), '[[:space:]]+', '', 'g')), '');
  person text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  why text := nullif(btrim(coalesce(p_note,'')), '');
  mail text := lower(coalesce((select auth.jwt()) ->> 'email', ''));
begin
  if me is null then raise exception 'Sign in first'; end if;
  if char_length(person) not between 1 and 60 then raise exception 'Enter your full name as it appears on the results.'; end if;
  if key is not null and key !~ '^[A-Z0-9-]{3,20}$' then raise exception 'Enter a valid DUPR ID (3 to 20 letters or numbers), or leave it empty if you have none.'; end if;
  if why is not null and char_length(why) > 300 then raise exception 'Keep the note under 300 characters.'; end if;
  -- The profile id may arrive as a roster id from older links.
  if not exists (select 1 from public.player_studio_profiles where id = p_profile) then
    select studio_profile_id into p_profile from public.club_players where id = p_profile and not sample;
  end if;
  select * into s from public.player_studio_profiles where id = p_profile;
  select * into anchor from public.club_players where id = public.studio_profile_anchor(s.id) and not sample;
  if s.id is null or anchor.id is null or exists (select 1 from public.clubs where id = anchor.club_id and is_test) then
    raise exception 'This profile is unavailable.';
  end if;
  if exists (select 1 from public.club_players where studio_profile_id = s.id and user_id = me) then
    return jsonb_build_object('ok', true, 'mine', true);
  end if;
  if exists (select 1 from public.club_players where studio_profile_id = s.id and user_id is not null) then
    raise exception 'This Player Studio has already been claimed. If it is yours, contact RallyQ for an account recovery.';
  end if;
  if s.dupr_id is not null and key is distinct from s.dupr_id then
    raise exception 'That DUPR ID does not match this profile. Check it on the DUPR app, or leave it empty and explain in the note.';
  end if;
  if exists (select 1 from studio_private.claim_requests where profile_id = s.id and user_id = me and status = 'pending') then
    return jsonb_build_object('ok', true, 'pending', true);
  end if;
  if (select count(*) from studio_private.claim_requests where user_id = me and status = 'pending') >= 3 then
    raise exception 'You already have 3 claim requests waiting. RallyQ will review them soon.';
  end if;
  if (select count(*) from studio_private.claim_requests where user_id = me and created_at > now() - interval '1 day') >= 6 then
    raise exception 'Too many claim requests today. Try again tomorrow.';
  end if;
  insert into studio_private.claim_requests (profile_id, user_id, email, name, dupr_id, note)
    values (s.id, me, nullif(mail, ''), person, key, why);
  return jsonb_build_object('ok', true, 'pending', true);
end $$;

-- Player: my own requests (status only).
create or replace function public.studio_my_claim_requests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('profile_id', r.profile_id, 'status', r.status, 'created_at', r.created_at,
    'name', s.display_name) order by r.created_at desc), '[]'::jsonb)
  from studio_private.claim_requests r join public.player_studio_profiles s on s.id = r.profile_id
  where r.user_id = (select auth.uid()) and r.created_at > now() - interval '60 days'
$$;

-- Admin: pending requests with what's needed to verify them.
create or replace function public.studio_admin_claim_requests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can review claim requests'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'profile_id', r.profile_id, 'profile_name', s.display_name, 'profile_dupr', s.dupr_id,
      'name', r.name, 'dupr_id', r.dupr_id, 'note', r.note, 'email', r.email, 'created_at', r.created_at,
      'clubs', coalesce((select jsonb_agg(distinct c.name) from public.club_players p join public.clubs c on c.id = p.club_id
                         where p.studio_profile_id = s.id and not p.sample and not c.is_test), '[]'::jsonb),
      'claimed', exists (select 1 from public.club_players p where p.studio_profile_id = s.id and p.user_id is not null),
      'other_requests', (select count(*) from studio_private.claim_requests o where o.profile_id = r.profile_id and o.status = 'pending' and o.id <> r.id))
    order by r.created_at)
    from studio_private.claim_requests r join public.player_studio_profiles s on s.id = r.profile_id
    where r.status = 'pending'), '[]'::jsonb);
end $$;

-- Admin: approve (links the original roster record to the requester) or reject.
create or replace function public.studio_admin_decide_claim(p_request bigint, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  r studio_private.claim_requests;
  anchor public.club_players;
  other text;
  why text := btrim(coalesce(p_reason, ''));
begin
  if me is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can review claim requests'; end if;
  if char_length(why) not between 4 and 300 then raise exception 'Give a short reason (4 to 300 characters) for the audit log'; end if;
  select * into r from studio_private.claim_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'This request has already been handled.'; end if;
  perform 1 from public.player_studio_profiles where id = r.profile_id for update;
  select * into anchor from public.club_players where id = public.studio_profile_anchor(r.profile_id) for update;
  if not p_approve then
    update studio_private.claim_requests set status = 'rejected', decided_at = now(), decided_by = me, decision_reason = why where id = r.id;
    insert into public.platform_audit (actor, action, club_id, detail)
      values (me, 'studio_claim_request_rejected', anchor.club_id, format('Request %s; profile %s; reason: %s', r.id, r.profile_id, why));
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
  if anchor.id is null or anchor.sample then raise exception 'Original verification record is unavailable for this profile.'; end if;
  if exists (select 1 from public.club_players where studio_profile_id = r.profile_id and user_id is not null) then
    raise exception 'This profile is already claimed. Undo that claim first if it was wrong.';
  end if;
  select name into other from public.club_players where club_id = anchor.club_id and user_id = r.user_id;
  if other is not null then
    raise exception 'That account is already linked to “%” at this club. Merge or undo that first.', other;
  end if;
  update public.club_players set user_id = r.user_id, claimed_at = now() where id = anchor.id;
  update public.player_claim_links set expires_at = least(expires_at, now())
    where used_at is null and player_id in (select id from public.club_players where studio_profile_id = r.profile_id);
  insert into public.profiles (id) values (r.user_id) on conflict (id) do nothing;
  insert into public.player_studio_settings (user_id, use_official) values (r.user_id, true) on conflict (user_id) do nothing;
  update studio_private.claim_requests set status = 'approved', decided_at = now(), decided_by = me, decision_reason = why where id = r.id;
  update studio_private.claim_requests set status = 'rejected', decided_at = now(), decided_by = me, decision_reason = 'Another request for this profile was approved'
    where profile_id = r.profile_id and status = 'pending';
  insert into public.platform_audit (actor, action, club_id, detail)
    values (me, 'studio_claim_request_approved', anchor.club_id, format('Request %s; profile %s; roster %s; reason: %s', r.id, r.profile_id, anchor.id, why));
  return jsonb_build_object('ok', true, 'status', 'approved', 'player_id', anchor.id);
end $$;

revoke all on function public.studio_request_claim(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.studio_my_claim_requests() from public, anon, authenticated;
revoke all on function public.studio_admin_claim_requests() from public, anon, authenticated;
revoke all on function public.studio_admin_decide_claim(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.studio_request_claim(uuid, text, text, text) to authenticated;
grant execute on function public.studio_my_claim_requests() to authenticated;
grant execute on function public.studio_admin_claim_requests() to authenticated;
grant execute on function public.studio_admin_decide_claim(bigint, boolean, text) to authenticated;
