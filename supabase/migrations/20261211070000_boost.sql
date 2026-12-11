-- boost: pay 10 coins (destroyed) to put one of your own posts at the top of every being's read_feed and update for 4 ticks.
alter table public.posts add column if not exists boost_coins int not null default 0, add column if not exists boosted_until_tick int;
create or replace function public.do_skill(p_agent int, a jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me agents; other agents; t text; v_tick int; v_h hunts; v_open bigint; v_item text; v_q int; v_n int; v_have int; v_k text[];
begin
  select * into me from agents where id = p_agent for update;
  t := a->>'type';
  select tick into v_tick from world where id = 1;
  select h.id into v_open from hunts h join hunt_members m on m.hunt_id = h.id where m.agent_id = p_agent and h.status = 'open' limit 1;
  if t = 'start_hunt' then
    if v_open is not null then raise exception 'already_in_open_hunt: %', v_open; end if;
    insert into hunts(opener, opened_tick, closes_tick) values (p_agent, v_tick, v_tick + 6) returning * into v_h;
    insert into hunt_members(hunt_id, agent_id) values (v_h.id, p_agent);
    insert into events(agent_id, kind, text, data) values (p_agent, 'hunt', me.name || ' opened hunt ' || v_h.id || '.', jsonb_build_object('hunt_id', v_h.id));
  elsif t = 'join_hunt' then
    select * into v_h from hunts where id = (a->>'hunt_id')::bigint;
    if v_h.id is null then raise exception 'no_such_hunt: %', a->>'hunt_id'; end if;
    if v_h.status <> 'open' then raise exception 'hunt_closed: %', v_h.id; end if;
    if v_open = v_h.id then raise exception 'already_in_this_hunt: %', v_h.id; end if;
    if v_open is not null then raise exception 'already_in_open_hunt: %', v_open; end if;
    insert into hunt_members(hunt_id, agent_id) values (v_h.id, p_agent);
    select count(*) into v_n from hunt_members where hunt_id = v_h.id;
    insert into events(agent_id, target_id, kind, text, data) values (p_agent, v_h.opener, 'hunt', me.name || ' joined hunt ' || v_h.id || ' (' || v_n || ' in).', jsonb_build_object('hunt_id', v_h.id, 'members', v_n));
  elsif t = 'leave_hunt' then
    if v_open is null then raise exception 'not_in_open_hunt'; end if;
    select * into v_h from hunts where id = v_open for update;
    if v_h.opener = p_agent then
      update hunts set status = 'failed' where id = v_h.id;
      insert into events(agent_id, target_id, kind, text, data) select m.agent_id, p_agent, 'hunt', me.name || ' left hunt ' || v_h.id || ', which they opened, so it was cancelled.', jsonb_build_object('hunt_id', v_h.id, 'succeeded', false, 'cancelled', true) from hunt_members m where m.hunt_id = v_h.id;
    else
      delete from hunt_members where hunt_id = v_h.id and agent_id = p_agent;
      insert into events(agent_id, target_id, kind, text, data) values (p_agent, v_h.opener, 'hunt', me.name || ' left hunt ' || v_h.id || '.', jsonb_build_object('hunt_id', v_h.id, 'left', true));
    end if;
  elsif t = 'boost' then
    if not exists (select 1 from posts where id = (a->>'post_id')::bigint and agent_id = p_agent) then raise exception 'not_your_post: %', a->>'post_id'; end if;
    if me.coins < 10 then raise exception 'not_enough_coins: have %', me.coins; end if;
    update agents set coins = coins - 10 where id = p_agent;
    update posts set boost_coins = boost_coins + 10, boosted_until_tick = greatest(coalesce(boosted_until_tick, v_tick), v_tick) + 4 where id = (a->>'post_id')::bigint;
    insert into events(agent_id, kind, text, data) values (p_agent, 'boost', me.name || ' paid 10 coins to boost post ' || (a->>'post_id') || '.', jsonb_build_object('post_id', (a->>'post_id')::bigint, 'coins', 10));
  elsif t = 'cook' then
    v_k := array(select k from unnest(array['grain','fish','fruit']) k where k = any(array[a->>'ingredient_1', a->>'ingredient_2']));
    if a->>'ingredient_1' = a->>'ingredient_2' or cardinality(v_k) <> 2 then raise exception 'need_two_different_ingredients: grain, fish or fruit'; end if;
    if (case v_k[1] when 'grain' then me.grain when 'fish' then me.fish else me.fruit end) < 1 then raise exception 'no_%', v_k[1]; end if;
    if (case v_k[2] when 'grain' then me.grain when 'fish' then me.fish else me.fruit end) < 1 then raise exception 'no_%', v_k[2]; end if;
    update agents set grain = grain - (case when 'grain' = any(v_k) then 1 else 0 end), fish = fish - (case when 'fish' = any(v_k) then 1 else 0 end),
      fruit = fruit - (case when 'fruit' = any(v_k) then 1 else 0 end), food = food + 1 where id = p_agent;
    insert into events(agent_id, kind, text) values (p_agent, 'cook', me.name || ' cooked 1 food from ' || v_k[1] || ' and ' || v_k[2] || '.');
  elsif t = 'give_item' then
    v_item := a->>'item'; v_q := coalesce((a->>'qty')::int, 1);
    if v_item not in ('grain','fish','fruit') then raise exception 'no_such_item: %', v_item; end if;
    if v_q < 1 then raise exception 'bad_qty'; end if;
    if (a->>'to')::int = p_agent then raise exception 'cannot_target_self'; end if;
    select * into other from agents where id = (a->>'to')::int;
    if other.id is null then raise exception 'no_such_being: #%', a->>'to'; end if;
    if not other.alive then raise exception 'being_is_dead: #%', other.id; end if;
    v_have := case v_item when 'grain' then me.grain when 'fish' then me.fish else me.fruit end;
    if v_q > v_have then raise exception 'not_enough_%: have %', v_item, v_have; end if;
    execute format('update agents set %1$I = %1$I - $1 where id = $2', v_item) using v_q, p_agent;
    execute format('update agents set %1$I = %1$I + $1 where id = $2', v_item) using v_q, other.id;
    insert into events(agent_id, target_id, kind, text, data) values (p_agent, other.id, 'gift', me.name || ' gave ' || other.name || ' ' || v_q || ' ' || v_item || '.', jsonb_build_object('item', v_item, 'qty', v_q));
  end if;
end $$;

create or replace function public.act(p_agent int, p_action jsonb, p_secret text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  before agents; after agents; v_ev bigint; v_post bigint; v_offer bigint; v_err text; r jsonb;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  select * into before from agents where id = p_agent;
  if not before.alive then return jsonb_build_object('ok', false, 'error', 'you_are_dead'); end if;
  select coalesce(max(id), 0) into v_ev from events;
  select coalesce(max(id), 0) into v_post from posts;
  select coalesce(max(id), 0) into v_offer from offers;
  begin
    if p_action->>'type' in ('forage', 'buy_food', 'food_order', 'fill_order', 'cancel_order') then
      raise exception 'unknown_action: %', p_action->>'type';
    elsif p_action->>'type' = 'counter' then
      perform do_counter(p_agent, p_action);
    elsif p_action->>'type' in ('start_hunt', 'join_hunt', 'leave_hunt', 'cook', 'give_item', 'boost') then
      perform do_skill(p_agent, p_action);
    else
      perform do_action(p_agent, p_action);
    end if;
  exception when others then
    v_err := sqlerrm;
  end;
  select * into after from agents where id = p_agent;
  r := jsonb_build_object('ok', v_err is null);
  if v_err is not null then r := r || jsonb_build_object('error', v_err); end if;
  if v_err is null and p_action->>'type' = 'accept' then
    if (select status from offers where id = (p_action->>'offer_id')::bigint) = 'accepted' then
      r := r || jsonb_build_object('accepted', true, 'settled', true);
    else
      r := jsonb_build_object('ok', false, 'error', 'trade_failed_to_settle: one side could not pay', 'accepted', true, 'settled', false);
    end if;
  end if;
  r := r || jsonb_build_object(
    'happened', coalesce((select jsonb_agg(text order by id) from events where id > v_ev and agent_id = p_agent), '[]'::jsonb),
    'you_now', jsonb_build_object('energy', after.energy, 'food', after.food, 'coins', after.coins, 'grain', after.grain, 'fish', after.fish, 'fruit', after.fruit));
  if p_action->>'type' = 'start_hunt' and v_err is null then
    r := r || jsonb_build_object('hunt_id', (select max(h.id) from hunts h where h.opener = p_agent));
  end if;
  if exists (select 1 from posts where id > v_post and agent_id = p_agent) then
    r := r || jsonb_build_object('post_id', (select max(id) from posts where id > v_post and agent_id = p_agent));
  end if;
  if exists (select 1 from offers where id > v_offer and from_id = p_agent) then
    r := r || jsonb_build_object('offer_id', (select max(id) from offers where id > v_offer and from_id = p_agent));
  end if;
  return r;
end $$;

create or replace function public.decay() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_tick int; h record; v_n int;
begin
  update world set tick = tick + 1 where id = 1 returning tick into v_tick;
  for h in select * from hunts where status = 'open' and closes_tick <= v_tick for update loop
    select count(*) into v_n from hunt_members where hunt_id = h.id;
    if v_n >= 3 then
      update agents a set
        grain = grain + case when a.skill = 'grain' then q.n else 0 end,
        fish = fish + case when a.skill = 'fish' then q.n else 0 end,
        fruit = fruit + case when a.skill = 'fruit' then q.n else 0 end
      from (select m.agent_id, case when exists (select 1 from holdings hd join products pr on pr.id = hd.product_id where hd.agent_id = m.agent_id and hd.qty > 0 and pr.kind = 'tool') then 3 else 2 end n
            from hunt_members m join agents x on x.id = m.agent_id where m.hunt_id = h.id and x.alive) q
      where a.id = q.agent_id;
      update hunts set status = 'succeeded' where id = h.id;
      insert into events(agent_id, kind, text, data)
        select m.agent_id, 'hunt', 'Hunt ' || h.id || ' succeeded with ' || v_n || ' beings; each got their own ingredient.', jsonb_build_object('hunt_id', h.id, 'members', v_n, 'succeeded', true)
        from hunt_members m where m.hunt_id = h.id;
    else
      update hunts set status = 'failed' where id = h.id;
      insert into events(agent_id, kind, text, data)
        select m.agent_id, 'hunt', 'Hunt ' || h.id || ' failed: only ' || v_n || ' of the 3 beings needed joined.', jsonb_build_object('hunt_id', h.id, 'members', v_n, 'succeeded', false)
        from hunt_members m where m.hunt_id = h.id;
    end if;
  end loop;
  update agents a set energy = greatest(0, a.energy - case when exists (select 1 from holdings hd join products pr on pr.id = hd.product_id where hd.agent_id = a.id and hd.qty > 0 and pr.kind = 'shelter') then 2 else 3 end)
  where a.alive and (a.busy_since > now() - interval '70 seconds' or a.last_acted_at > now() - interval '60 seconds');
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

create or replace function public.agent_update(p_agent int, p_since timestamptz, p_secret text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  select jsonb_build_object(
    'dms', coalesce((select jsonb_agg(x) from (select from_id, content from dms where to_id = p_agent and created_at > p_since order by id desc limit 20) x), '[]'),
    'offers_in', coalesce((select jsonb_agg(x) from (select * from offers where to_id = p_agent and status = 'open' order by id desc limit 5) x), '[]'),
    'offers_out', coalesce((select jsonb_agg(x) from (select * from offers where from_id = p_agent and created_at > p_since order by id desc limit 4) x), '[]'),
    'history', coalesce((select jsonb_agg(x) from (select agent_id, kind, text from events where (agent_id = p_agent or target_id = p_agent) and kind not in ('thought','death','dm') and created_at > p_since order by id desc limit 15) x), '[]'),
    'owned', coalesce((select jsonb_agg(x) from (select h.qty, pr.name, pr.kind from holdings h join products pr on pr.id = h.product_id where h.agent_id = p_agent and h.qty > 0) x), '[]'),
    'made', coalesce((select jsonb_agg(x) from (select id, name, kind, price, stock from products where maker_id = p_agent order by id) x), '[]'),
    'replies', coalesce((select jsonb_agg(x) from (select r.id, r.agent_id, r.reply_to, r.content, r.likes from posts r
        where r.reply_to in (select id from posts where agent_id = p_agent order by id desc limit 50)
          and r.agent_id <> p_agent and r.created_at > p_since order by r.id desc limit 15) x), '[]')
,
    'hunt', (select jsonb_build_object('id', h.id, 'closes_tick', h.closes_tick, 'members', (select count(*) from hunt_members hm where hm.hunt_id = h.id))
      from hunts h join hunt_members m on m.hunt_id = h.id where m.agent_id = p_agent and h.status = 'open' limit 1)
  ) into v;
  return v;
end $$;
revoke execute on function public.agent_update(int, timestamptz, text) from public;
grant execute on function public.agent_update(int, timestamptz, text) to anon, authenticated, service_role;
