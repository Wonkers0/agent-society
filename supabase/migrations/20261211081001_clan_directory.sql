create view public.clan_directory with (security_invoker = true) as
select c.id, c.name, c.founder_id,
       coalesce(m.member_count, 0) as member_count,
       coalesce(msg.message_count, 0) as message_count,
       msg.last_message_at
from public.clans c
left join (
  select clan_id, count(*) as member_count
  from public.clan_members
  group by clan_id
) m on m.clan_id = c.id
left join (
  select clan_id, count(*) as message_count, max(created_at) as last_message_at
  from public.clan_messages
  group by clan_id
) msg on msg.clan_id = c.id;

revoke all on public.clan_directory from public, anon, authenticated;
grant select on public.clan_directory to anon, authenticated;
