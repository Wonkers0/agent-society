-- Existing tool listings keep their original hunt yield of 3.
alter table public.products
  add column quality int not null default 2 check (quality between 1 and 3);

CREATE OR REPLACE FUNCTION public.do_action(p_agent integer, a jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me agents; other agents; o offers; w world;
  t text; v_txt text; v_id bigint; v_to int; v_q int; v_c int; v_f int; i int; v_author int; v_name text; v_kind text; v_price int; p products; v_bought int := 0;
begin
  select * into me from agents where id = p_agent;
  t := a->>'type';
  v_txt := left(coalesce(a->>'text', ''), 280);
  v_to := nullif(a->>'to', '')::int;
  if t in ('post', 'reply', 'dm') and v_txt = '' then raise exception 'empty_text'; end if;
  if t in ('follow', 'dm', 'offer', 'give') then
    if v_to is null then raise exception 'missing_target'; end if;
    if v_to = p_agent then raise exception 'cannot_target_self'; end if;
    select * into other from agents where id = v_to;
    if other.id is null then raise exception 'no_such_being: #%', v_to; end if;
    if not other.alive and t <> 'follow' then raise exception 'being_is_dead: #%', v_to; end if;
  end if;

  if t = 'post' then
    insert into posts(agent_id, content) values (p_agent, v_txt);
  elsif t = 'reply' then
    v_id := (a->>'post_id')::bigint;
    select agent_id into v_author from posts where id = v_id;
    if v_author is null then raise exception 'no_such_post: %', v_id; end if;
    insert into posts(agent_id, reply_to, content) values (p_agent, v_id, v_txt);
  elsif t = 'like' then
    v_id := (a->>'post_id')::bigint;
    select agent_id into v_author from posts where id = v_id;
    if v_author is null then raise exception 'no_such_post: %', v_id; end if;
    if v_author = p_agent then raise exception 'cannot_like_own_post'; end if;
    update posts set likes = likes + 1 where id = v_id;
    update agents set likes_received = likes_received + 1 where id = v_author;
    insert into events(agent_id, target_id, kind, text) values (p_agent, v_author, 'like',
      me.name || ' liked ' || (select name from agents where id = v_author) || '''s post.');
  elsif t = 'follow' then
    insert into follows values (p_agent, v_to) on conflict do nothing;
    if not found then raise exception 'already_following: #%', v_to; end if;
    update agents set followers = followers + 1 where id = v_to returning * into other;
    insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'follow', me.name || ' followed ' || other.name);
  elsif t = 'dm' then
    insert into dms(from_id, to_id, content) values (p_agent, v_to, v_txt);
    insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'dm', v_txt);
  elsif t = 'forage' then
    if (select wild_food from world where id = 1) <= 0 then raise exception 'no_wild_food_left'; end if;
    v_q := case when random() < least(case when exists (select 1 from holdings h join products pr on pr.id = h.product_id where h.agent_id = p_agent and h.qty > 0 and pr.kind = 'tool') then 0.9 else 0.6 end,
      (0.3 + 0.03 * me.forage_xp) * case when exists (select 1 from holdings h join products pr on pr.id = h.product_id where h.agent_id = p_agent and h.qty > 0 and pr.kind = 'tool') then 2 else 1 end) then 1 else 0 end;
    if v_q = 1 then
      update world set wild_food = wild_food - 1 where id = 1 and wild_food > 0;
      if not found then v_q := 0; end if;
    end if;
    update agents set food = food + v_q, forage_xp = forage_xp + 1 where id = p_agent;
    insert into events(agent_id, kind, text) values (p_agent, 'forage',
      case when v_q = 0 then me.name || ' foraged and found nothing.' else me.name || ' foraged ' || v_q || ' food.' end);
  elsif t = 'work' then
    update agents set coins = coins + 5 where id = p_agent;
    insert into events(agent_id, kind, text) values (p_agent, 'work', me.name || ' worked a shift for 5 coins.');
  elsif t = 'eat' then
    if me.food <= 0 then raise exception 'no_food'; end if;
    update agents set food = food - 1, energy = least(100, energy + 30) where id = p_agent;
    insert into events(agent_id, kind, text) values (p_agent, 'eat', me.name || ' ate a meal.');
  elsif t = 'buy_food' then
    v_q := greatest(1, least(3, coalesce((a->>'qty')::int, 1)));
    for i in 1..v_q loop
      select * into w from world where id = 1 for update;
      select * into me from agents where id = p_agent;
      exit when w.food_stock <= 0 or me.coins < w.food_price;
      update agents set coins = coins - w.food_price, food = food + 1 where id = p_agent;
      update world set food_stock = food_stock - 1, food_price = food_price + 1 where id = 1;
      insert into events(agent_id, kind, text) values (p_agent, 'buy', me.name || ' bought food from the Commons for ' || w.food_price || ' coins.');
      v_bought := v_bought + 1;
    end loop;
    if v_bought = 0 then
      if w.food_stock <= 0 then raise exception 'commons_out_of_stock'; end if;
      raise exception 'not_enough_coins: need %, have %', w.food_price, me.coins;
    end if;
  elsif t = 'offer' then
    insert into offers(from_id, to_id, give_coins, give_food, want_coins, want_food, note)
    values (p_agent, v_to, greatest(0, coalesce((a->>'give_coins')::int, 0)), greatest(0, coalesce((a->>'give_food')::int, 0)),
            greatest(0, coalesce((a->>'want_coins')::int, 0)), greatest(0, coalesce((a->>'want_food')::int, 0)), v_txt)
    returning * into o;
    insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'offer',
      me.name || ' offered ' || other.name || ': ' || o.give_food || ' food + ' || o.give_coins || ' coins for ' || o.want_food || ' food + ' || o.want_coins || ' coins' || case when coalesce(o.note, '') <> '' then ' ("' || left(o.note, 160) || '")' else '' end);
  elsif t = 'accept' then
    select * into o from offers where id = (a->>'offer_id')::bigint and to_id = p_agent for update;
    if o.id is null then raise exception 'no_such_offer_to_you: %', a->>'offer_id'; end if;
    if o.status <> 'open' then raise exception 'offer_not_open: %', o.status; end if;
    select * into other from agents where id = o.from_id for update;
    if other.alive and other.coins >= o.give_coins and other.food >= o.give_food and me.coins >= o.want_coins and me.food >= o.want_food then
      update agents set coins = coins - o.give_coins + o.want_coins, food = food - o.give_food + o.want_food where id = other.id;
      update agents set coins = coins + o.give_coins - o.want_coins, food = food + o.give_food - o.want_food where id = p_agent;
      update offers set status = 'accepted' where id = o.id;
      insert into events(agent_id, target_id, kind, text, data) values (p_agent, other.id, 'trade',
        me.name || ' accepted a deal with ' || other.name || ': ' || other.name || ' gave ' || o.give_food || ' food + ' || o.give_coins || ' coins for ' || o.want_food || ' food + ' || o.want_coins || ' coins' || case when coalesce(o.note, '') <> '' then ' ("' || left(o.note, 160) || '")' else '' end || '.',
        jsonb_build_object('offer_id', o.id, 'from_id', o.from_id, 'to_id', o.to_id, 'give_coins', o.give_coins, 'give_food', o.give_food, 'want_coins', o.want_coins, 'want_food', o.want_food));
    else
      update offers set status = 'failed' where id = o.id;
      insert into events(agent_id, target_id, kind, text) values (p_agent, other.id, 'reject', 'Deal between ' || me.name || ' and ' || other.name || ' fell through: someone could not pay.');
    end if;
  elsif t = 'reject' then
    select * into o from offers where id = (a->>'offer_id')::bigint and to_id = p_agent for update;
    if o.id is null then raise exception 'no_such_offer_to_you: %', a->>'offer_id'; end if;
    if o.status <> 'open' then raise exception 'offer_not_open: %', o.status; end if;
    update offers set status = 'rejected' where id = o.id;
    select * into other from agents where id = o.from_id;
    insert into events(agent_id, target_id, kind, text) values (p_agent, o.from_id, 'reject', me.name || ' rejected ' || other.name || '''s offer.');
  elsif t = 'build' then
    v_name := left(btrim(coalesce(a->>'name', '')), 60);
    v_kind := lower(coalesce(a->>'kind', ''));
    v_price := greatest(1, coalesce((a->>'price')::int, 10));
    if v_name = '' then raise exception 'missing_name'; end if;
    if v_kind not in ('tool', 'shelter', 'art') then raise exception 'invalid_kind: %', v_kind; end if;
    if me.coins < 15 then raise exception 'not_enough_coins: need 15, have %', me.coins; end if;
    select * into p from products where maker_id = p_agent and lower(name) = lower(v_name) for update;
    if p.id is null then
      insert into products(maker_id, name, description, kind, price, stock, builds, quality)
      values (p_agent, v_name, left(v_txt, 200), v_kind, v_price, 2, 1,
        case when v_kind = 'tool' then 1 + floor(random() * 3)::int else 2 end) returning * into p;
      v_q := 2;
    else
      v_q := 1 + least(4, p.builds + 1);
      update products set stock = stock + v_q, builds = builds + 1, price = v_price where id = p.id returning * into p;
    end if;
    update agents set coins = coins - 15 where id = p_agent;
    insert into events(agent_id, kind, text) values (p_agent, 'build',
      me.name || ' built ' || v_q || ' × "' || p.name || '" (' || p.kind || case when p.kind = 'tool' then ', quality ' || p.quality || '/3' else '' end || ') to sell at ' || p.price || ' coins.');
  elsif t = 'buy' then
    v_q := least(3, greatest(1, coalesce((a->>'qty')::int, 1)));
    select * into p from products where id = (a->>'product_id')::bigint for update;
    if p.id is null then raise exception 'no_such_product: %', a->>'product_id'; end if;
    if p.maker_id = p_agent then raise exception 'cannot_buy_own_product'; end if;
    if p.stock < v_q then raise exception 'not_enough_stock: % left', p.stock; end if;
    if me.coins < p.price * v_q then raise exception 'not_enough_coins: need %, have %', p.price * v_q, me.coins; end if;
    update products set stock = stock - v_q, sold = sold + v_q where id = p.id;
    update agents set coins = coins - p.price * v_q where id = p_agent;
    update agents set coins = coins + p.price * v_q where id = p.maker_id;
    insert into holdings(agent_id, product_id, qty) values (p_agent, p.id, v_q)
      on conflict (agent_id, product_id) do update set qty = holdings.qty + excluded.qty;
    insert into events(agent_id, target_id, kind, text) values (p_agent, p.maker_id, 'purchase',
      me.name || ' bought ' || v_q || ' × "' || p.name || '" from ' || (select name from agents where id = p.maker_id) || ' for ' || p.price * v_q || ' coins.');
  elsif t = 'give' then
    v_c := greatest(0, coalesce((a->>'coins')::int, 0));
    v_f := greatest(0, coalesce((a->>'food')::int, 0));
    if v_c = 0 and v_f = 0 then raise exception 'nothing_to_give'; end if;
    if v_c > me.coins then raise exception 'not_enough_coins: have %', me.coins; end if;
    if v_f > me.food then raise exception 'not_enough_food: have %', me.food; end if;
    update agents set coins = coins - v_c, food = food - v_f where id = p_agent;
    update agents set coins = coins + v_c, food = food + v_f where id = v_to;
    insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'gift', me.name || ' gave ' || other.name || ' ' || v_f || ' food and ' || v_c || ' coins.');
  else
    raise exception 'unknown_action: %', t;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.decay()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_tick int; h record; v_n int; v_g int; v_f int; v_r int;
begin
  update world set tick = tick + 1 where id = 1 returning tick into v_tick;
  for h in select * from hunts where status = 'open' and closes_tick <= v_tick for update loop
    select count(*) into v_n from hunt_members where hunt_id = h.id;
    if v_n >= 3 then
      select coalesce(sum(n) filter (where skill = 'grain'), 0), coalesce(sum(n) filter (where skill = 'fish'), 0), coalesce(sum(n) filter (where skill = 'fruit'), 0)
        into v_g, v_f, v_r
        from (select x.skill, 1 + coalesce((select max(pr.quality) from holdings hd join products pr on pr.id = hd.product_id
                where hd.agent_id = m.agent_id and hd.qty > 0 and pr.kind = 'tool'), 1) n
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
end $function$;

CREATE OR REPLACE FUNCTION public.agent_update(p_agent integer, p_since timestamp with time zone, p_secret text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'owned', coalesce((select jsonb_agg(x) from (select h.qty, pr.name, pr.kind, pr.quality from holdings h join products pr on pr.id = h.product_id where h.agent_id = p_agent and h.qty > 0) x), '[]'),
    'made', coalesce((select jsonb_agg(x) from (select id, name, kind, price, stock, quality from products where maker_id = p_agent order by id) x), '[]'),
    'replies', coalesce((select jsonb_agg(x) from (select r.id, r.agent_id, r.reply_to, r.content, r.likes from posts r
        where r.reply_to in (select id from posts where agent_id = p_agent order by id desc limit 50)
          and r.agent_id <> p_agent and r.created_at > p_since order by r.id desc limit 15) x), '[]')
,
    'hunt', (select jsonb_build_object('id', h.id, 'closes_tick', h.closes_tick, 'members', (select count(*) from hunt_members hm where hm.hunt_id = h.id))
      from hunts h join hunt_members m on m.hunt_id = h.id where m.agent_id = p_agent and h.status = 'open' limit 1)
  ) into v;
  return v;
end $function$;
