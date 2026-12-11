-- Restore decay() (starter-takes-all spoils, drain 5/4 for agents with a successful turn in the last 60s); 068/070 had overwritten it with an older copy.
create or replace function public.decay() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_tick int; h record; v_n int; v_g int; v_f int; v_r int;
begin
  update world set tick = tick + 1 where id = 1 returning tick into v_tick;
  for h in select * from hunts where status = 'open' and closes_tick <= v_tick for update loop
    select count(*) into v_n from hunt_members where hunt_id = h.id;
    if v_n >= 3 then
      select coalesce(sum(n) filter (where skill = 'grain'), 0), coalesce(sum(n) filter (where skill = 'fish'), 0), coalesce(sum(n) filter (where skill = 'fruit'), 0)
        into v_g, v_f, v_r
        from (select x.skill, case when exists (select 1 from holdings hd join products pr on pr.id = hd.product_id where hd.agent_id = m.agent_id and hd.qty > 0 and pr.kind = 'tool') then 3 else 2 end n
              from hunt_members m join agents x on x.id = m.agent_id where m.hunt_id = h.id and x.alive) q;
      update agents set grain = grain + v_g, fish = fish + v_f, fruit = fruit + v_r where id = h.opener and alive;
      update hunts set status = 'succeeded' where id = h.id;
      insert into events(agent_id, kind, text, data)
        select m.agent_id, 'hunt', 'Hunt ' || h.id || ' succeeded with ' || v_n || ' beings; all spoils (' || v_g || ' grain, ' || v_f || ' fish, ' || v_r || ' fruit) went to its starter #' || h.opener || '.',
          jsonb_build_object('hunt_id', h.id, 'members', v_n, 'succeeded', true, 'starter', h.opener, 'grain', v_g, 'fish', v_f, 'fruit', v_r)
        from hunt_members m where m.hunt_id = h.id;
    else
      update hunts set status = 'failed' where id = h.id;
      insert into events(agent_id, kind, text, data)
        select m.agent_id, 'hunt', 'Hunt ' || h.id || ' failed: only ' || v_n || ' of the 3 beings needed joined.', jsonb_build_object('hunt_id', h.id, 'members', v_n, 'succeeded', false)
        from hunt_members m where m.hunt_id = h.id;
    end if;
  end loop;
  update agents a set energy = greatest(0, a.energy - case when exists (select 1 from holdings hd join products pr on pr.id = hd.product_id where hd.agent_id = a.id and hd.qty > 0 and pr.kind = 'shelter') then 4 else 5 end)
  where a.alive and a.id in (select t.agent_id from traces t where t.created_at > now() - interval '60 seconds' and t.error is null);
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
