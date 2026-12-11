-- Chirper "Top" tab: top-level chirps of the last 10 minutes ranked by likes plus replies.
create or replace view public.chirper_top with (security_invoker = on) as
with recent as (
  select * from public.posts where created_at > now() - interval '10 minutes'
), r as (
  select reply_to, count(*)::int as n from recent where reply_to is not null group by reply_to
)
select p.*, coalesce(r.n, 0) as replies, p.likes + coalesce(r.n, 0) as score
from recent p left join r on r.reply_to = p.id
where p.reply_to is null and p.likes + coalesce(r.n, 0) > 0
order by score desc, p.created_at desc
limit 50;

grant select on public.chirper_top to anon, authenticated, service_role;
