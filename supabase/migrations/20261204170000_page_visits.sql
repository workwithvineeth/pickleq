-- Anonymous page-open counts (Central Open page, public Player Studios). No names, no IPs:
-- only the page key and a random per-browser id the page makes itself. Only RallyQ admins can read totals.
create table if not exists studio_private.page_visits(
 id bigint generated always as identity primary key,
 page text not null check (length(page) between 1 and 80),
 visitor text not null check (length(visitor) between 8 and 64),
 at timestamptz not null default now());
create index if not exists page_visits_page_at on studio_private.page_visits(page,at);
alter table studio_private.page_visits enable row level security;
revoke all on studio_private.page_visits from public, anon, authenticated;

create or replace function public.log_page_visit(p_page text, p_visitor text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if p_page is null or p_page !~ '^[a-z0-9-]{1,40}(:[0-9a-f-]{36})?$' then return; end if;
 if p_visitor is null or p_visitor !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
 -- one row per browser per page per 30 minutes keeps refreshes and spam out of the count
 if exists(select 1 from studio_private.page_visits v where v.page=p_page and v.visitor=p_visitor and v.at>now()-interval '30 minutes') then return; end if;
 insert into studio_private.page_visits(page,visitor) values(p_page,p_visitor);
end $$;

create or replace function public.admin_page_visit_stats()
returns table(page text, opens bigint, visitors bigint, opens_today bigint, last_open timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
 if (select auth.uid()) is null or not public.is_platform_admin() then raise exception 'Only RallyQ admins can see page visits'; end if;
 return query select case when v.page like 'studio:%' then 'studio' else v.page end as pg,
  count(*)::bigint, count(distinct v.visitor)::bigint,
  count(*) filter (where v.at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::bigint,
  max(v.at)
 from studio_private.page_visits v group by 1 order by 2 desc;
end $$;

revoke all on function public.log_page_visit(text,text) from public;
grant execute on function public.log_page_visit(text,text) to anon, authenticated;
revoke all on function public.admin_page_visit_stats() from public, anon, authenticated;
grant execute on function public.admin_page_visit_stats() to authenticated;
