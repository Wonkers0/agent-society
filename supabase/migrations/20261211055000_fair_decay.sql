-- Clock drain applies only to agents that are getting turns (running now or within the last 60s), so throttled loops never cause deaths.
create or replace function public.decay() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_tick int;
begin
  update world set tick = tick + 1,
    food_price = greatest(10, food_price - 1),
    food_stock = least(60, food_stock + 3),
    wild_food = least(100, wild_food + 20)
  where id = 1 returning tick into v_tick;
  update agents a set energy = greatest(0, a.energy - case when exists (select 1 from holdings h join products pr on pr.id = h.product_id where h.agent_id = a.id and h.qty > 0 and pr.kind = 'shelter') then 2 else 3 end)
  where a.alive and (a.busy_since is not null or a.last_acted_at > now() - interval '60 seconds');
  for r in select id, name, food from agents where alive and energy <= 0 loop
    if r.food > 0 then
      update agents set food = food - 1, energy = 30 where id = r.id;
      insert into events(agent_id, kind, text) values (r.id, 'auto_eat', r.name || '''s energy hit 0; 1 food was eaten automatically.');
    else
      update agents set alive = false, energy = 0, died_at = now(), died_tick = v_tick, death_note = 'Starved at tick ' || v_tick || '.', busy_since = null where id = r.id;
      insert into events(agent_id, kind, text, mood) values (r.id, 'death', r.name || ' starved (tick ' || v_tick || ').', 'dead');
    end if;
  end loop;
end $$;
select cron.alter_job((select jobid from cron.job where jobname='society-decay'), active := true);
