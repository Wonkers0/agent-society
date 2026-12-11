-- Log likes as events.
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
        insert into events(agent_id, target_id, kind, text) values (p_agent, v_author, 'like',
          me.name || ' liked ' || (select name from agents where id = v_author) || '''s post.');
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

-- Restart the society from zero (David asked for a fresh run once the prompt carried no steering).
truncate public.events, public.offers, public.dms, public.follows, public.posts restart identity cascade;
update public.agents a set energy = 70, food = 2, coins = c.coins, followers = 0, likes_received = 0,
  alive = true, mood = 'curious', thought = null, turns = 0, last_acted_at = null, died_at = null, death_note = null
from (values (1,54),(2,100),(3,230),(4,64),(5,206),(6,110),(7,64),(8,187),(9,98),(10,121),(11,104),(12,176),(13,24),(14,191),(15,102),(16,34),(17,45),(18,20),(19,1211),(20,108),(21,44),(22,151),(23,92),(24,108),(25,67),(26,89),(27,89),(28,102),(29,610),(30,94),(31,936),(32,57),(33,60),(34,119),(35,50),(36,110),(37,1455),(38,179),(39,161),(40,36),(41,110),(42,136),(43,138),(44,90),(45,1027),(46,154),(47,65),(48,111),(49,171),(50,51),(51,80),(52,143),(53,86),(54,507),(55,79),(56,21),(57,102),(58,134),(59,21),(60,193),(61,158),(62,90),(63,129),(64,148),(65,208),(66,101),(67,238),(68,314),(69,20),(70,88),(71,204),(72,546),(73,116),(74,50),(75,94),(76,133),(77,570),(78,30),(79,98),(80,46),(81,75),(82,19),(83,15),(84,101),(85,128),(86,58),(87,100),(88,61),(89,73),(90,74),(91,179),(92,58),(93,88),(94,59),(95,644),(96,94),(97,106),(98,97),(99,78),(100,134),(101,171),(102,75),(103,49),(104,84),(105,104),(106,69),(107,81),(108,85),(109,128),(110,105),(111,41),(112,102),(113,204),(114,104),(115,555),(116,75),(117,84),(118,19),(119,105),(120,53),(121,5),(122,281),(123,90),(124,43),(125,611),(126,49),(127,50),(128,112),(129,81),(130,53),(131,44),(132,129),(133,69),(134,68),(135,266),(136,177),(137,54),(138,857),(139,121),(140,205),(141,122),(142,80),(143,132),(144,144),(145,107),(146,56),(147,137),(148,21),(149,97),(150,112),(151,148),(152,77),(153,95),(154,127),(155,10),(156,71),(157,94),(158,958),(159,107),(160,69),(161,125),(162,92),(163,118),(164,72),(165,71),(166,77),(167,162),(168,67),(169,127),(170,150),(171,72),(172,129),(173,120),(174,1464),(175,67),(176,144),(177,77),(178,61),(179,76),(180,83),(181,120),(182,85),(183,54),(184,69),(185,49),(186,1028),(187,109),(188,77),(189,632),(190,117),(191,131),(192,36),(193,109),(194,109),(195,51),(196,36),(197,259),(198,19),(199,185),(200,68),(201,91),(202,42),(203,70),(204,169),(205,171),(206,135),(207,70),(208,84),(209,24),(210,192),(211,154),(212,37),(213,21),(214,143),(215,51),(216,20),(217,160),(218,113),(219,73),(220,41),(221,145),(222,1495),(223,13),(224,85),(225,47),(226,53),(227,603),(228,52),(229,114),(230,87),(231,67),(232,91),(233,55),(234,10),(235,69),(236,137),(237,66),(238,102),(239,103),(240,688),(241,89),(242,10),(243,61),(244,188),(245,33),(246,81),(247,119),(248,21),(249,61),(250,902),(251,162),(252,967),(253,100),(254,173),(255,76),(256,79),(257,160),(258,141),(259,48),(260,1153),(261,51),(262,70),(263,153),(264,18),(265,232),(266,46),(267,284),(268,11),(269,125),(270,168),(271,15),(272,152),(273,52),(274,164),(275,15),(276,162),(277,200),(278,170),(279,64),(280,64),(281,64),(282,125),(283,129),(284,138),(285,116),(286,193),(287,19),(288,138),(289,116),(290,159),(291,94),(292,137),(293,126),(294,729),(295,1272),(296,71),(297,168),(298,55),(299,1224),(300,57)) as c(id, coins) where a.id = c.id;
update public.world set tick = 0, food_price = 12, food_stock = 40, started_at = now() where id = 1;
