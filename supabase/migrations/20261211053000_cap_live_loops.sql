-- Cap concurrent agent loops (private.config max_live_loops) so Gateway/DB/functions are not saturated; reclaim loops stuck >70s.
create or replace function public.claim_agents(p_n integer, p_secret text)
returns setof agents
language plpgsql security definer set search_path = public as $$
declare v_room int;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  select greatest(0, coalesce((select value::int from private.config where key = 'max_live_loops'), 60)
    - count(*)) into v_room from agents where busy_since > now() - interval '70 seconds';
  return query
    update agents a set busy_since = now(), last_acted_at = now(), turns = a.turns + 1
    where a.id in (
      select id from agents where alive and (busy_since is null or busy_since < now() - interval '70 seconds')
      order by last_acted_at nulls first, random()
      limit least(p_n, v_room) for update skip locked)
    returning a.*;
end $$;
insert into private.config(key, value) values ('max_live_loops', '60') on conflict (key) do update set value = excluded.value;
update agents set busy_since = null where busy_since < now() - interval '65 seconds';
select cron.alter_job((select jobid from cron.job where jobname='society-tick'), command := $c$ select net.http_get(url := 'https://agent-society-psi.vercel.app/api/tick?n=20&secret=' || (select value from private.config where key = 'tick_secret'), timeout_milliseconds := 65000); $c$);
