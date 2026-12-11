-- Continuous tool loops: energy drains on the clock (decay job every 15s = 1 tick), agents are claimed only when idle, conversations persist per agent.
alter table public.agents add column if not exists convo jsonb not null default '[]'::jsonb;
alter table public.agents add column if not exists busy_since timestamptz;
alter table public.agents add column if not exists seen_at timestamptz;
alter table public.agents add column if not exists last_forage_at timestamptz;
alter table public.agents add column if not exists last_work_at timestamptz;

create or replace function public.decay() returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_tick int;
begin
  update world set tick = tick + 1,
    food_price = greatest(10, food_price - 1),
    food_stock = least(60, food_stock + 3)
  where id = 1 returning tick into v_tick;
  update agents a set energy = greatest(0, a.energy - case when exists (select 1 from holdings h join products pr on pr.id = h.product_id where h.agent_id = a.id and h.qty > 0 and pr.kind = 'shelter') then 1 else 2 end)
  where a.alive;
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
revoke execute on function public.decay() from public, anon, authenticated;

create or replace function public.claim_agents(p_n integer, p_secret text)
returns setof agents
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  return query
    update agents a set busy_since = now(), last_acted_at = now(), turns = a.turns + 1
    where a.id in (
      select id from agents where alive and (busy_since is null or busy_since < now() - interval '90 seconds')
      order by last_acted_at nulls first, random()
      limit p_n for update skip locked)
    returning a.*;
end $$;

create or replace function public.refund_turn(p_agent int, p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update agents set busy_since = null, turns = greatest(0, turns - 1) where id = p_agent;
end $$;

create or replace function public.save_convo(p_agent int, p_convo jsonb, p_seen timestamptz, p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update agents set convo = p_convo, seen_at = p_seen, busy_since = null where id = p_agent;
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
  if p_action->>'type' = 'forage' and before.last_forage_at > now() - interval '60 seconds' then
    return jsonb_build_object('ok', false, 'error', 'cooldown: you can forage again in ' || ceil(extract(epoch from before.last_forage_at + interval '60 seconds' - now())) || 's');
  end if;
  if p_action->>'type' = 'work' and before.last_work_at > now() - interval '60 seconds' then
    return jsonb_build_object('ok', false, 'error', 'cooldown: you can work again in ' || ceil(extract(epoch from before.last_work_at + interval '60 seconds' - now())) || 's');
  end if;
  select coalesce(max(id), 0) into v_ev from events;
  select coalesce(max(id), 0) into v_post from posts;
  select coalesce(max(id), 0) into v_offer from offers;
  begin
    if p_action->>'type' in ('food_order', 'fill_order', 'cancel_order') then
      perform do_order(p_agent, p_action);
    else
      perform do_action(p_agent, p_action);
    end if;
  exception when others then
    v_err := sqlerrm;
  end;
  if v_err is null and p_action->>'type' = 'forage' then update agents set last_forage_at = now() where id = p_agent; end if;
  if v_err is null and p_action->>'type' = 'work' then update agents set last_work_at = now() where id = p_agent; end if;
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
    'you_now', jsonb_build_object('energy', after.energy, 'food', after.food, 'coins', after.coins));
  if exists (select 1 from posts where id > v_post and agent_id = p_agent) then
    r := r || jsonb_build_object('post_id', (select max(id) from posts where id > v_post and agent_id = p_agent));
  end if;
  if exists (select 1 from offers where id > v_offer and from_id = p_agent) then
    r := r || jsonb_build_object('offer_id', (select max(id) from offers where id > v_offer and from_id = p_agent));
  end if;
  return r;
end $$;


