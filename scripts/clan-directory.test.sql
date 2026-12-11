-- Run in a disposable PostgreSQL 15+ cluster.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create publication supabase_realtime;
\ir ../supabase/migrations/20261211025918_schema.sql
\ir ../supabase/migrations/20261211077901_clans.sql
\ir ../supabase/migrations/20261211081001_clan_directory.sql

insert into public.agents (id, name) values (1, 'Lee'), (2, 'Kim');
insert into public.clans (name) values ('Quiet'), ('Biggest'), ('Recent'), ('Older'), ('Empty');
insert into public.clan_members (clan_id, agent_id)
  select id, 1 from public.clans where name <> 'Empty'
  union all
  select id, 2 from public.clans where name = 'Biggest';
insert into public.clan_messages (clan_id, content, created_at)
  select c.id, 'Message', fixture.stamp::timestamptz
  from public.clans c
  join (values ('Biggest', '2026-01-01T00:00:00Z'), ('Biggest', '2026-01-02T00:00:00Z'),
               ('Recent', '2026-01-04T00:00:00Z'), ('Older', '2026-01-03T00:00:00Z'))
    fixture(name, stamp) on fixture.name = c.name;

set local role anon;
do $$
begin
  if (select array_agg(name order by member_count desc, last_message_at desc nulls last, id) from public.clan_directory)
     is distinct from array['Biggest', 'Recent', 'Older', 'Quiet', 'Empty'] then
    raise exception 'Expected directory ranking by members, then most recent message';
  end if;
  if not exists (select 1 from public.clan_directory where name = 'Biggest' and member_count = 2 and message_count = 2 and last_message_at = '2026-01-02T00:00:00Z')
     or not exists (select 1 from public.clan_directory where name = 'Empty' and member_count = 0 and message_count = 0 and last_message_at is null) then
    raise exception 'Directory counts must avoid multiplying members and messages and include empty clans';
  end if;
end
$$;
rollback;
\echo Clan directory SQL integration passed.
