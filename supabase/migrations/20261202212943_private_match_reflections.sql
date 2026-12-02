-- Reflections belong to one signed-in player and an actual verified official match.
-- They are never selected by any public profile or export function.
create table public.player_reflections (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 match_id uuid not null references public.club_matches(id) on delete cascade,
 note text not null check(char_length(note)<=1200),
 updated_at timestamptz not null default now(),
 primary key(owner_id,match_id)
);
alter table public.player_reflections enable row level security;
revoke all on public.player_reflections from public,anon,authenticated;
grant select,insert,update,delete on public.player_reflections to authenticated;
create policy "read own match reflections" on public.player_reflections for select to authenticated using(owner_id=(select auth.uid()));
create policy "write reflection on verified own match" on public.player_reflections for insert to authenticated with check(
 owner_id=(select auth.uid()) and exists(select 1 from jsonb_array_elements(public.studio_official_history()) m where m->>'id'=match_id::text)
);
create policy "edit own verified match reflection" on public.player_reflections for update to authenticated using(owner_id=(select auth.uid())) with check(
 owner_id=(select auth.uid()) and exists(select 1 from jsonb_array_elements(public.studio_official_history()) m where m->>'id'=match_id::text)
);
create policy "remove own match reflection" on public.player_reflections for delete to authenticated using(owner_id=(select auth.uid()));
create function public.studio_reflection_touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=now();return new;end $$;
revoke all on function public.studio_reflection_touch() from public,anon,authenticated;
create trigger player_reflections_updated before insert or update on public.player_reflections for each row execute function public.studio_reflection_touch();
