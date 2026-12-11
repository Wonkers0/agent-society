-- Last energy reading of each tool-loop trace saved in [p_from, p_to), as one jsonb array of [agent_id, epoch_ms, energy],
-- so /replay loads energy history in small time windows instead of downloading every trace's steps.
create or replace function public.replay_energy(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_array(t.agent_id, floor(extract(epoch from t.created_at) * 1000)::bigint, e.energy) order by t.created_at, t.id), '[]'::jsonb)
  from public.traces t
  cross join lateral (
    select (s.step -> 'result' -> 'you_now' ->> 'energy')::numeric as energy
    from jsonb_array_elements(case when jsonb_typeof(t.steps) = 'array' then t.steps else '[]'::jsonb end) with ordinality as s(step, i)
    where jsonb_typeof(s.step -> 'result' -> 'you_now' -> 'energy') = 'number'
    order by s.i desc
    limit 1
  ) e
  where t.created_at >= p_from and t.created_at < p_to and p_to - p_from <= interval '5 minutes';
$$;

grant execute on function public.replay_energy(timestamptz, timestamptz) to anon, authenticated;
