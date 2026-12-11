-- Read-only views for /stats: tool calls in the current run (since world.started_at), counted by tool name and by agent.
create or replace view public.stats_tool_calls with (security_invoker = true) as
select s->>'tool' as tool,
       count(*)::int as calls,
       count(*) filter (where jsonb_typeof(s->'result') = 'object'
         and ((s->'result'->>'ok') = 'false' or coalesce(s->'result'->'error', 'null'::jsonb) <> 'null'::jsonb))::int as failed
from public.traces t
cross join lateral jsonb_array_elements(case when jsonb_typeof(t.steps) = 'array' then t.steps else '[]'::jsonb end) s
where t.created_at >= (select started_at from public.world where id = 1)
group by 1;

create or replace view public.stats_agent_tool_calls with (security_invoker = true) as
select t.agent_id,
       sum(case when jsonb_typeof(t.steps) = 'array' then jsonb_array_length(t.steps) else 0 end)::int as calls
from public.traces t
where t.created_at >= (select started_at from public.world where id = 1)
group by 1;

grant select on public.stats_tool_calls, public.stats_agent_tool_calls to anon, authenticated;
