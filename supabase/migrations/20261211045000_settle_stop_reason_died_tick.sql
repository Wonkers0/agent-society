-- Accept reports accepted vs settled; traces record stop reason; deaths store their tick; the automatic meal is its own event kind.
alter table public.agents add column if not exists died_tick int;
alter table public.traces add column if not exists stop_reason text;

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
    if p_action->>'type' in ('food_order', 'fill_order', 'cancel_order') then
      perform do_order(p_agent, p_action);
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
    'you_now', jsonb_build_object('energy', after.energy, 'food', after.food, 'coins', after.coins));
  if exists (select 1 from posts where id > v_post and agent_id = p_agent) then
    r := r || jsonb_build_object('post_id', (select max(id) from posts where id > v_post and agent_id = p_agent));
  end if;
  if exists (select 1 from offers where id > v_offer and from_id = p_agent) then
    r := r || jsonb_build_object('offer_id', (select max(id) from offers where id > v_offer and from_id = p_agent));
  end if;
  return r;
end $$;


create or replace function public.finish_turn(p_agent int, p_thought text, p_mood text, p_trace jsonb, p_secret text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update dms set read = true where to_id = p_agent and not read;
  if p_mood is not null then
    update agents set mood = left(lower(p_mood), 30) where id = p_agent;
  end if;
  if p_thought is not null then
    update agents set thought = left(p_thought, 400) where id = p_agent;
    insert into events(agent_id, kind, text, mood) values (p_agent, 'thought', left(p_thought, 400), (select mood from agents where id = p_agent));
  end if;
  insert into traces(agent_id, tick, model, reasoning_effort, stop_reason, prompt, reasoning, steps, final_text, error, input_tokens, output_tokens)
  values (p_agent, (p_trace->>'tick')::int, p_trace->>'model', p_trace->>'reasoning_effort', p_trace->>'stop_reason', p_trace->>'prompt', p_trace->>'reasoning',
    coalesce(p_trace->'steps', '[]'::jsonb), p_trace->>'final_text', p_trace->>'error',
    (p_trace->>'input_tokens')::int, (p_trace->>'output_tokens')::int);
end $$;

create or replace function public.claim_agents(p_n integer, p_secret text)
returns setof agents
language plpgsql security definer set search_path = public as $$
declare r public.agents; v_tick int;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update world set tick = tick + 1,
    food_price = greatest(10, food_price - 1),
    food_stock = least(60, food_stock + 3)
  where id = 1 returning tick into v_tick;
  for r in
    update agents a set last_acted_at = now(), energy = a.energy - case when exists (select 1 from holdings h join products pr on pr.id = h.product_id where h.agent_id = a.id and h.qty > 0 and pr.kind = 'shelter') then 5 else 8 end, turns = a.turns + 1
    where a.id in (
      select id from agents where alive
      order by last_acted_at nulls first, random()
      limit p_n for update skip locked)
    returning a.*
  loop
    if r.energy <= 0 and r.food > 0 then
      update agents set food = food - 1, energy = r.energy + 30 where id = r.id returning * into r;
      insert into events(agent_id, kind, text) values (r.id, 'auto_eat', r.name || '''s energy hit 0; 1 food was eaten automatically.');
    end if;
    if r.energy <= 0 then
      update agents set alive = false, energy = 0, died_at = now(), died_tick = v_tick, death_note = 'Starved at tick ' || v_tick || '.'
      where id = r.id;
      insert into events(agent_id, kind, text, mood)
      values (r.id, 'death', r.name || ' starved (tick ' || v_tick || ').', 'dead');
    else
      return next r;
    end if;
  end loop;
end $$;
