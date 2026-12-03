-- Accepted entries have player identities before a draw; this creates no matches, entries or account ownership.
alter table public.registrations add column studio_player_ids uuid[];
create function public.studio_accepted_registration_players() returns trigger language plpgsql security definer set search_path='' as $$
declare ids uuid[]:='{}'; person jsonb; pid uuid; key text; i integer:=0; kind text; fresh boolean; mail text;
begin
 if new.status<>'accepted' or exists(select 1 from public.clubs where id=new.club_id and is_test) then
  new.studio_player_ids:=case when tg_op='UPDATE' then old.studio_player_ids else null end;return new;
 end if;
 if new.entry_id is not null then
  select player_ids into new.studio_player_ids from public.entries where id=new.entry_id and club_id=new.club_id;
  return new;
 end if;
 select d.kind into kind from public.divisions d where d.id=new.division_id;
 for person in select value from jsonb_array_elements(new.players) loop
  i:=i+1;pid:=null;fresh:=false;key:=nullif(upper(btrim(person->>'duprId')),'');
  if tg_op='UPDATE' and old.studio_player_ids[i] is not null and
   (key is not distinct from nullif(upper(btrim(old.players->(i-1)->>'duprId')),'') and
    (key is not null or (person->>'name'=old.players->(i-1)->>'name' and coalesce(person->>'phone','')=coalesce(old.players->(i-1)->>'phone','')))) then
   select id into pid from public.club_players where id=old.studio_player_ids[i] and club_id=new.club_id and not sample;
  end if;
  if pid is null and key is not null then
   select id into pid from public.club_players where club_id=new.club_id and not sample and upper(btrim(dupr_id))=key order by created_at,id limit 1;
  end if;
  if pid is null then
   insert into public.club_players(club_id,name,dupr_id,dupr_singles,dupr_doubles)
    values(new.club_id,btrim(person->>'name'),key,case when kind='singles' then nullif(person->>'dupr','')::numeric end,case when kind='doubles' then nullif(person->>'dupr','')::numeric end) returning id into pid;
   fresh:=true;
  end if;
  -- A later entry cannot replace the email on an existing identity. No ownership comes from registration.user_id.
  if fresh then
   mail:=public.clean_email(person->>'email');
   if mail is not null then insert into public.club_player_emails(player_id,club_id,email) values(pid,new.club_id,mail);end if;
  end if;
  ids:=array_append(ids,pid);
 end loop;
 new.studio_player_ids:=ids;return new;
end $$;
revoke all on function public.studio_accepted_registration_players() from public,anon,authenticated;
create trigger registrations_studio_players before insert or update on public.registrations for each row execute function public.studio_accepted_registration_players();
update public.registrations r set studio_player_ids=null where r.status='accepted' and exists(select 1 from public.clubs c where c.id=r.club_id and not c.is_test);

-- Support verified-match cleanup and foreign-key checks without scanning private notes.
create index player_reflections_match_idx on public.player_reflections(match_id);
