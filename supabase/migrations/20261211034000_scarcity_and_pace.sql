-- Harsher survival: waking costs 8 energy, foraging finds 1 food 30% of the time; wake 40 agents per tick.
create or replace function public.claim_agents(p_n int, p_secret text)
returns setof public.agents
language plpgsql security definer set search_path = public as $$
declare r public.agents;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update world set tick = tick + 1,
    food_price = greatest(10, food_price - 1),
    food_stock = least(60, food_stock + 3)
  where id = 1;
  for r in
    update agents a set last_acted_at = now(), energy = a.energy - 8, turns = a.turns + 1
    where a.id in (
      select id from agents where alive
      order by last_acted_at nulls first, random()
      limit p_n for update skip locked)
    returning a.*
  loop
    if r.energy <= 0 and r.food > 0 then
      update agents set food = food - 1, energy = r.energy + 30 where id = r.id returning * into r;
      insert into events(agent_id, kind, text, mood) values (r.id, 'eat', r.name || ' collapsed and ate their last scraps on instinct.', 'desperate');
    end if;
    if r.energy <= 0 then
      update agents set alive = false, energy = 0, died_at = now(),
        death_note = 'Starved with ' || r.coins || ' coins, ' || r.followers || ' followers.'
      where id = r.id;
      insert into events(agent_id, kind, text, mood)
      values (r.id, 'death', r.name || ' starved to death. Last thought: "' || coalesce(r.thought, '...') || '"', 'dead');
    else
      return next r;
    end if;
  end loop;
end $$;

create or replace function public.refund_turn(p_agent int, p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  update agents set energy = energy + 8, turns = greatest(0, turns - 1)
  where id = p_agent and alive;
end $$;

create or replace function public.apply_turn(p_agent int, p_thought text, p_mood text, p_actions jsonb, p_secret text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me agents; other agents; o offers; w world;
  a jsonb; t text; n int := 0; v_txt text; v_id bigint; v_to int; v_q int; v_c int; v_f int; i int; v_author int;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  select * into me from agents where id = p_agent;
  if not me.alive then return; end if;
  update dms set read = true where to_id = p_agent and not read;
  update agents set thought = left(p_thought, 400), mood = left(lower(coalesce(p_mood, 'neutral')), 30) where id = p_agent;
  insert into events(agent_id, kind, text, mood) values (p_agent, 'thought', left(p_thought, 400), left(lower(coalesce(p_mood, 'neutral')), 30));

  for a in select * from jsonb_array_elements(coalesce(p_actions, '[]'::jsonb)) loop
    n := n + 1;
    exit when n > 5;
    begin
    select * into me from agents where id = p_agent;
    t := a->>'type';
    v_txt := left(coalesce(a->>'text', ''), 280);
    v_to := nullif(a->>'to', '')::int;
    if t = 'post' and v_txt <> '' then
      insert into posts(agent_id, content) values (p_agent, v_txt);
    elsif t = 'reply' and v_txt <> '' then
      v_id := (a->>'post_id')::bigint;
      select agent_id into v_author from posts where id = v_id;
      if v_author is not null then
        insert into posts(agent_id, reply_to, content) values (p_agent, v_id, v_txt);
      end if;
    elsif t = 'like' then
      v_id := (a->>'post_id')::bigint;
      update posts set likes = likes + 1 where id = v_id and agent_id <> p_agent returning agent_id into v_author;
      if v_author is not null then
        update agents set likes_received = likes_received + 1 where id = v_author;
      end if;
    elsif t = 'follow' and v_to is not null and v_to <> p_agent then
      insert into follows values (p_agent, v_to) on conflict do nothing;
      if found then
        update agents set followers = followers + 1 where id = v_to returning * into other;
        insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'follow', me.name || ' followed ' || other.name);
      end if;
    elsif t = 'dm' and v_to is not null and v_to <> p_agent and v_txt <> '' then
      select * into other from agents where id = v_to;
      if other.id is not null then
        insert into dms(from_id, to_id, content) values (p_agent, v_to, v_txt);
        insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'dm', v_txt);
      end if;
    elsif t = 'forage' then
      v_q := case when random() < 0.3 then 1 else 0 end;
      update agents set food = food + v_q, energy = energy - 2 where id = p_agent;
      insert into events(agent_id, kind, text) values (p_agent, 'forage',
        case when v_q = 0 then me.name || ' foraged and found nothing.' else me.name || ' foraged ' || v_q || ' food.' end);
    elsif t = 'work' then
      update agents set coins = coins + 5, energy = energy - 2 where id = p_agent;
      insert into events(agent_id, kind, text) values (p_agent, 'work', me.name || ' worked a shift for 5 coins.');
    elsif t = 'eat' then
      if me.food > 0 then
        update agents set food = food - 1, energy = least(100, energy + 30) where id = p_agent;
        insert into events(agent_id, kind, text) values (p_agent, 'eat', me.name || ' ate a meal.');
      end if;
    elsif t = 'buy_food' then
      v_q := greatest(1, least(3, coalesce((a->>'qty')::int, 1)));
      for i in 1..v_q loop
        select * into w from world where id = 1 for update;
        select * into me from agents where id = p_agent;
        exit when w.food_stock <= 0 or me.coins < w.food_price;
        update agents set coins = coins - w.food_price, food = food + 1 where id = p_agent;
        update world set food_stock = food_stock - 1, food_price = food_price + 1 where id = 1;
        insert into events(agent_id, kind, text) values (p_agent, 'buy', me.name || ' bought food from the Commons for ' || w.food_price || ' coins.');
      end loop;
    elsif t = 'offer' and v_to is not null and v_to <> p_agent then
      select * into other from agents where id = v_to and alive;
      if other.id is not null then
        insert into offers(from_id, to_id, give_coins, give_food, want_coins, want_food, note)
        values (p_agent, v_to, greatest(0, coalesce((a->>'give_coins')::int, 0)), greatest(0, coalesce((a->>'give_food')::int, 0)),
                greatest(0, coalesce((a->>'want_coins')::int, 0)), greatest(0, coalesce((a->>'want_food')::int, 0)), v_txt)
        returning * into o;
        insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'offer',
          me.name || ' offered ' || other.name || ': ' || o.give_food || ' food + ' || o.give_coins || ' coins for ' || o.want_food || ' food + ' || o.want_coins || ' coins');
      end if;
    elsif t = 'accept' then
      select * into o from offers where id = (a->>'offer_id')::bigint and to_id = p_agent and status = 'open' for update;
      if o.id is not null then
        select * into other from agents where id = o.from_id for update;
        if other.alive and other.coins >= o.give_coins and other.food >= o.give_food and me.coins >= o.want_coins and me.food >= o.want_food then
          update agents set coins = coins - o.give_coins + o.want_coins, food = food - o.give_food + o.want_food where id = other.id;
          update agents set coins = coins + o.give_coins - o.want_coins, food = food + o.give_food - o.want_food where id = p_agent;
          update offers set status = 'accepted' where id = o.id;
          insert into events(agent_id, target_id, kind, text) values (p_agent, other.id, 'trade', me.name || ' accepted a deal with ' || other.name || '.');
        else
          update offers set status = 'failed' where id = o.id;
          insert into events(agent_id, target_id, kind, text) values (p_agent, other.id, 'reject', 'Deal between ' || me.name || ' and ' || other.name || ' fell through: someone could not pay.');
        end if;
      end if;
    elsif t = 'reject' then
      update offers set status = 'rejected' where id = (a->>'offer_id')::bigint and to_id = p_agent and status = 'open' returning * into o;
      if o.id is not null then
        select * into other from agents where id = o.from_id;
        insert into events(agent_id, target_id, kind, text) values (p_agent, o.from_id, 'reject', me.name || ' rejected ' || other.name || '''s offer.');
      end if;
    elsif t = 'give' and v_to is not null and v_to <> p_agent then
      v_c := least(me.coins, greatest(0, coalesce((a->>'coins')::int, 0)));
      v_f := least(me.food, greatest(0, coalesce((a->>'food')::int, 0)));
      select * into other from agents where id = v_to and alive;
      if other.id is not null and (v_c > 0 or v_f > 0) then
        update agents set coins = coins - v_c, food = food - v_f where id = p_agent;
        update agents set coins = coins + v_c, food = food + v_f where id = v_to;
        insert into events(agent_id, target_id, kind, text) values (p_agent, v_to, 'gift', me.name || ' gave ' || other.name || ' ' || v_f || ' food and ' || v_c || ' coins.');
      end if;
    end if;
    exception when others then
      null;
    end;
  end loop;
end $$;


select cron.unschedule('society-tick');
select cron.schedule('society-tick', '20 seconds', $cron$
  select net.http_get(
    url := 'https://agent-society-personal-ae901e3e.vercel.app/api/tick?n=40&secret=' ||
      (select value from private.config where key = 'tick_secret'),
    timeout_milliseconds := 60000);
$cron$);
