-- RallyQ admins run any club without being a member (Vineeth, 30 Nov 2026).
-- 1. A support session now lasts a full match day (16 hours, was 4) and can be renewed while it runs.
-- 2. Approvals only look at REAL membership: a support session never stops a RallyQ admin approving that club's tournaments.

-- Real club staff (owner, admin, coach) of this club, not counting support sessions or helper accounts.
create or replace function public.is_real_staff(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.club_members m
    where m.club_id = cid and m.user_id = (select auth.uid())
      and m.support_until is null and m.role in ('owner', 'admin', 'coach')
      and not exists (select 1 from public.club_helpers h where h.user_id = m.user_id)
  )
$$;
revoke all on function public.is_real_staff(uuid) from public, anon, authenticated;

create or replace function public.admin_start_support(p_club uuid, p_reason text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare until timestamptz := now() + interval '16 hours'; existing public.club_members;
begin
  if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only PaddleQ admins can start a support session'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Say why you are opening this club (3+ characters)'; end if;
  if not exists (select 1 from public.clubs where id = p_club) then raise exception 'Club not found'; end if;
  select * into existing from public.club_members where club_id = p_club and user_id = (select auth.uid());
  if existing.user_id is not null and existing.support_until is null then
    perform public.audit('support_open_member', p_club, null, trim(p_reason));
    return null; -- already a real member: nothing to grant
  end if;
  insert into public.club_members (club_id, user_id, role, support_until) values (p_club, (select auth.uid()), 'admin', until)
  on conflict (club_id, user_id) do update set support_until = until, role = 'admin'
    where public.club_members.support_until is not null;
  perform public.audit('support_start', p_club, null, trim(p_reason));
  return until;
end $$;

create or replace function public.admin_decide_tournament(p_tournament uuid, p_approve boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tournaments;
begin
  if not public.is_platform_admin() then return jsonb_build_object('error', 'Only PaddleQ admins can approve tournaments'); end if;
  select * into t from public.tournaments where id = p_tournament;
  if t.id is null then return jsonb_build_object('error', 'Tournament not found'); end if;
  if public.is_real_staff(t.club_id) then return jsonb_build_object('error', 'You organise this club, so another PaddleQ admin must decide (or make the club trusted)'); end if;
  if t.approval = 'approved' then return jsonb_build_object('error', 'This tournament is already approved'); end if;
  if not p_approve and char_length(trim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('error', 'Give the club a reason'); end if;
  if p_approve then
    update public.tournaments set approval = 'approved', approval_reason = null, approval_decided_at = now(),
      listing_status = case when listing <> 'none' then 'approved' else listing_status end,
      reviewed_at = case when listing <> 'none' then now() else reviewed_at end
    where id = t.id;
  else
    update public.tournaments set approval = 'rejected', approval_reason = left(trim(p_reason), 300), approval_decided_at = now() where id = t.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.approval_queue()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then return jsonb_build_object('error', 'Only PaddleQ admins can see this'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'start_date', t.start_date, 'start_time', t.start_time, 'city', t.city, 'venue', t.venue,
      'club', c.name, 'club_id', c.id, 'trusted', c.trusted, 'upi_id', t.upi_id, 'entry_mode', t.entry_mode, 'listing', t.listing,
      'approval', t.approval, 'reason', t.approval_reason, 'expected', t.approval_expected,
      'requested_at', t.approval_requested_at, 'decided_at', t.approval_decided_at, 'courts', t.courts,
      'mine', public.is_real_staff(c.id),
      'entries', (select count(*) from public.registrations r where r.tournament_id = t.id and r.status in ('pending', 'accepted')),
      'divisions', (select coalesce(jsonb_agg(jsonb_build_object('name', d.name, 'kind', d.kind, 'fee', d.fee, 'cap', d.cap) order by d.sort), '[]'::jsonb)
                    from public.divisions d where d.tournament_id = t.id))
    order by (t.approval = 'submitted') desc, t.approval_requested_at desc nulls last), '[]'::jsonb)
    from public.tournaments t join public.clubs c on c.id = t.club_id
    where not c.is_test and (t.approval = 'submitted' or (t.approval_decided_at > now() - interval '30 days' and t.approval_requested_at is not null)));
end $$;
