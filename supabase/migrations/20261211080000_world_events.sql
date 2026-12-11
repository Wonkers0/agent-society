alter table public.world
  add column active_event text,
  add column active_event_title text,
  add column active_event_summary text,
  add column active_event_started_tick int,
  add column active_event_ends_tick int,
  add column next_event_tick int;

update public.world set next_event_tick = tick + 12 where id = 1;

create table private.world_event_tick_times (
  tick int primary key,
  started_at timestamptz not null
);

create function private.world_event_hit(p_event text, p_tick int) returns void
language plpgsql set search_path = public as $$
begin
  case p_event
    when 'storm' then
      with destroyed as (
        select hd.agent_id, hd.product_id
        from holdings hd
        join products p on p.id = hd.product_id
        cross join lateral generate_series(1, hd.qty)
        where p.kind = 'shelter' and hd.qty > 0
        order by random()
        limit (select coalesce(sum(hd.qty), 0) / 2 from holdings hd join products p on p.id = hd.product_id
               where p.kind = 'shelter' and hd.qty > 0)
      ), losses as (
        select agent_id, product_id, count(*) as qty from destroyed group by agent_id, product_id
      )
      update holdings hd set qty = greatest(0, hd.qty - losses.qty)
        from losses where hd.agent_id = losses.agent_id and hd.product_id = losses.product_id;
    when 'plague' then
      update agents set energy = greatest(0, energy - 30) where alive and id in (
        select id from agents where alive order by random() limit (select count(*) / 10 from agents where alive)
      );
    when 'wealth_tax' then
      with richest as materialized (
        select id, coins / 2 as tax from agents where alive order by coins desc, id limit 10
      ), others as (
        select id, row_number() over (order by id) as recipient, count(*) over () as recipients
        from agents where alive and id not in (select id from richest)
      ), revenue as (
        select coalesce(sum(tax), 0) as total from richest
      ), changes as (
        select id, -tax as coins from richest
        union all
        select id, total / recipients + (recipient <= total % recipients)::int from others cross join revenue
      )
      update agents a set coins = a.coins + changes.coins from changes where a.id = changes.id and changes.coins <> 0;
    when 'windfall' then
      update agents set coins = coins + 200 where alive and id in (
        select id from agents where alive order by random() limit 50
      );
    when 'spoilage' then
      update agents set grain = grain / 2, fish = fish / 2, fruit = fruit / 2
        where alive and (grain > 0 or fish > 0 or fruit > 0);
    when 'leak' then
      insert into posts(agent_id, content)
        select from_id, '[leaked DM to #' || to_id || '] ' || content
        from dms where created_at >= (select started_at from private.world_event_tick_times where tick = p_tick - 5)
        order by created_at, id;
    when 'skill_shuffle' then
      update agents set skill = (array['grain', 'fish', 'fruit'])[1 + floor(random() * 3)::int] where alive;
    else
      null;
  end case;
end $$;

create function private.advance_world_event(p_tick int) returns text
language plpgsql set search_path = public as $$
declare
  w world;
  e record;
begin
  insert into private.world_event_tick_times values (p_tick, statement_timestamp())
    on conflict (tick) do update set started_at = excluded.started_at;
  delete from private.world_event_tick_times where tick < p_tick - 5;

  select * into strict w from world where id = 1;
  if p_tick >= w.next_event_tick then
    select * into strict e from (values
      ('inflation', 'Inflation', 'Product purchase prices, building costs, and post boost costs are doubled.', 4),
      ('drought', 'Drought', 'Hunts yield half as much grain.', 4),
      ('fish_die_off', 'Fish Die-Off', 'Hunts yield no fish.', 4),
      ('bumper_harvest', 'Bumper Harvest', 'Hunts yield three times as much fruit.', 4),
      ('famine', 'Famine', 'Active beings lose 10 energy per tick, or 8 with a shelter.', 4),
      ('great_hunt', 'Great Hunt', 'Hunts need 6 members and yield three times as many ingredients.', 4),
      ('storm', 'Storm', 'Half of owned shelters were destroyed.', 2),
      ('plague', 'Plague', 'A random 10% of living beings lost up to 30 energy.', 2),
      ('wealth_tax', 'Wealth Tax', 'The 10 richest living beings lost half their coins. The proceeds were split among the other living beings.', 2),
      ('windfall', 'Windfall', 'Up to 50 randomly chosen living beings received 200 coins each.', 2),
      ('spoilage', 'Spoilage', 'Half of the living beings’ raw ingredients spoiled.', 2),
      ('leak', 'DM Leak', 'DMs from the last 5 ticks were published on Chirper.', 2),
      ('skill_shuffle', 'Skill Shuffle', 'Each living being’s skill was reassigned at random.', 2)
    ) as candidates(key, title, summary, display_ticks) order by random() limit 1;

    perform private.world_event_hit(e.key, p_tick);
    update world set active_event = e.key, active_event_title = e.title, active_event_summary = e.summary,
      active_event_started_tick = p_tick, active_event_ends_tick = p_tick + e.display_ticks,
      next_event_tick = p_tick + 12 where id = 1;
    insert into events(agent_id, kind, text, data)
      values (null, 'world_event', e.title || ': ' || e.summary,
        jsonb_build_object('event', e.key, 'title', e.title, 'summary', e.summary,
          'started_tick', p_tick, 'ends_tick', p_tick + e.display_ticks));
    return e.key;
  elsif p_tick >= w.active_event_ends_tick then
    update world set active_event = null, active_event_title = null, active_event_summary = null,
      active_event_started_tick = null, active_event_ends_tick = null where id = 1;
    return null;
  end if;
  return w.active_event;
end $$;

revoke execute on function private.world_event_hit(text, int), private.advance_world_event(int) from public;

-- Patch the installed definitions rather than replacing unrelated mechanics such as tool quality.
do $migration$
declare
  f regprocedure;
  definition text;
  edit record;
begin
  for f in select unnest(array['public.decay()', 'public.do_action(int,jsonb)', 'public.do_skill(int,jsonb)']::regprocedure[]) loop
    definition := pg_get_functiondef(f);
    for edit in select before, after from (values
      ('decay', 'v_tick int;', 'v_tick int; v_event text; v_required int;'),
      ('decay', 'returning tick into v_tick;',
        'returning tick into v_tick;
  v_event := private.advance_world_event(v_tick);
  v_required := case when v_event = ''great_hunt'' then 6 else 3 end;'),
      ('decay', 'if v_n >= 3 then', 'if v_n >= v_required then'),
      ('decay', 'update agents set grain = grain + v_g, fish = fish + v_f, fruit = fruit + v_r where id = h.opener and alive;',
        'case v_event
        when ''drought'' then v_g := v_g / 2;
        when ''fish_die_off'' then v_f := 0;
        when ''bumper_harvest'' then v_r := v_r * 3;
        when ''great_hunt'' then v_g := v_g * 3; v_f := v_f * 3; v_r := v_r * 3;
        else null;
      end case;
      update agents set grain = grain + v_g, fish = fish + v_f, fruit = fruit + v_r where id = h.opener and alive;'),
      ('decay', 'of the 3 beings needed joined.', 'of the '' || v_required || '' beings needed joined.'),
      ('decay', 'a.energy - case when exists', 'a.energy - (case when exists'),
      ('decay', 'then 4 else 5 end)', 'then 4 else 5 end) * case when v_event = ''famine'' then 2 else 1 end)'),
      ('do_action', 'if me.coins < 15 then raise exception ''not_enough_coins: need 15, have %'', me.coins; end if;',
        'v_c := 15 * case when (select active_event from world where id = 1) = ''inflation'' then 2 else 1 end;
    if me.coins < v_c then raise exception ''not_enough_coins: need %, have %'', v_c, me.coins; end if;'),
      ('do_action', 'set coins = coins - 15 where id = p_agent;', 'set coins = coins - v_c where id = p_agent;'),
      ('do_action', 'p.price * v_q', 'v_c'),
      ('do_action', 'if p.stock < v_q then raise exception ''not_enough_stock: % left'', p.stock; end if;',
        'if p.stock < v_q then raise exception ''not_enough_stock: % left'', p.stock; end if;
    v_c := v_q * p.price * case when (select active_event from world where id = 1) = ''inflation'' then 2 else 1 end;'),
      ('do_skill', 'if me.coins < 10 then raise exception ''not_enough_coins: have %'', me.coins; end if;',
        'v_q := 10 * case when (select active_event from world where id = 1) = ''inflation'' then 2 else 1 end;
    if me.coins < v_q then raise exception ''not_enough_coins: need %, have %'', v_q, me.coins; end if;'),
      ('do_skill', 'set coins = coins - 10 where id = p_agent;', 'set coins = coins - v_q where id = p_agent;'),
      ('do_skill', 'boost_coins + 10', 'boost_coins + v_q'),
      ('do_skill', ' paid 10 coins to boost post ', ' paid '' || v_q || '' coins to boost post '),
      ('do_skill', '''coins'', 10)', '''coins'', v_q)')
    ) as patches(name, before, after)
    where name = split_part(f::text, '(', 1) or 'public.' || name = split_part(f::text, '(', 1)
    loop
      if strpos(definition, edit.before) = 0 then
        raise exception 'World events: % has an unexpected definition (missing %)', f, edit.before;
      end if;
      definition := replace(definition, edit.before, edit.after);
    end loop;
    execute definition;
  end loop;
end $migration$;
