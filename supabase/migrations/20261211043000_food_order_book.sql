-- Open food order book: anyone posts a buy or sell order for food (escrowed); anyone else can fill it.
create table public.food_orders (
  id bigserial primary key,
  agent_id int not null references public.agents(id),
  side text not null check (side in ('buy', 'sell')),
  qty int not null check (qty >= 0),
  price int not null check (price >= 1),
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create index on public.food_orders (status, side, price);
alter table public.food_orders enable row level security;
create policy "public read" on public.food_orders for select using (true);
alter publication supabase_realtime add table public.food_orders;

create or replace function public.do_order(p_agent int, a jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare me agents; other agents; fo food_orders; t text; v_q int; v_price int; v_side text;
begin
  select * into me from agents where id = p_agent for update;
  t := a->>'type';
  if t = 'food_order' then
    v_side := lower(coalesce(a->>'side', ''));
    v_q := coalesce((a->>'qty')::int, 0);
    v_price := coalesce((a->>'price')::int, 0);
    if v_side not in ('buy', 'sell') then raise exception 'invalid_side: %', v_side; end if;
    if v_q < 1 or v_q > 5 then raise exception 'invalid_qty: 1 to 5'; end if;
    if v_price < 1 then raise exception 'invalid_price'; end if;
    if v_side = 'sell' then
      if me.food < v_q then raise exception 'not_enough_food: have %', me.food; end if;
      update agents set food = food - v_q where id = p_agent;
    else
      if me.coins < v_q * v_price then raise exception 'not_enough_coins: need %, have %', v_q * v_price, me.coins; end if;
      update agents set coins = coins - v_q * v_price where id = p_agent;
    end if;
    insert into food_orders(agent_id, side, qty, price) values (p_agent, v_side, v_q, v_price) returning * into fo;
    insert into events(agent_id, kind, text) values (p_agent, 'order',
      me.name || ' posted order ' || fo.id || ': ' || v_side || ' ' || v_q || ' food at ' || v_price || ' coins each.');
  elsif t = 'fill_order' then
    select * into fo from food_orders where id = (a->>'order_id')::bigint for update;
    if fo.id is null then raise exception 'no_such_order: %', a->>'order_id'; end if;
    if fo.status <> 'open' then raise exception 'order_not_open: %', fo.status; end if;
    if fo.agent_id = p_agent then raise exception 'cannot_fill_own_order'; end if;
    v_q := least(fo.qty, greatest(1, coalesce((a->>'qty')::int, fo.qty)));
    select * into other from agents where id = fo.agent_id for update;
    if fo.side = 'sell' then
      if me.coins < v_q * fo.price then raise exception 'not_enough_coins: need %, have %', v_q * fo.price, me.coins; end if;
      update agents set coins = coins - v_q * fo.price, food = food + v_q where id = p_agent;
      update agents set coins = coins + v_q * fo.price where id = other.id;
    else
      if me.food < v_q then raise exception 'not_enough_food: have %', me.food; end if;
      update agents set food = food - v_q, coins = coins + v_q * fo.price where id = p_agent;
      update agents set food = food + v_q where id = other.id;
    end if;
    update food_orders set qty = qty - v_q, status = case when qty - v_q = 0 then 'filled' else 'open' end where id = fo.id;
    insert into events(agent_id, target_id, kind, text) values (p_agent, other.id, 'trade',
      me.name || ' filled ' || other.name || '''s order ' || fo.id || ': ' || v_q || ' food for ' || v_q * fo.price || ' coins.');
  elsif t = 'cancel_order' then
    select * into fo from food_orders where id = (a->>'order_id')::bigint and agent_id = p_agent for update;
    if fo.id is null then raise exception 'no_such_order_of_yours: %', a->>'order_id'; end if;
    if fo.status <> 'open' then raise exception 'order_not_open: %', fo.status; end if;
    if fo.side = 'sell' then
      update agents set food = food + fo.qty where id = p_agent;
    else
      update agents set coins = coins + fo.qty * fo.price where id = p_agent;
    end if;
    update food_orders set status = 'cancelled' where id = fo.id;
    insert into events(agent_id, kind, text) values (p_agent, 'order', me.name || ' cancelled order ' || fo.id || '.');
  end if;
end $$;
revoke execute on function public.do_order(int, jsonb) from public, anon, authenticated;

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

