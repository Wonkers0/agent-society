-- Run in a disposable local cluster: pg_virtualenv psql -Xf scripts/world-events.test.sql
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create role service_role;
create publication supabase_realtime;

\ir ../supabase/migrations/20261211025918_schema.sql
\ir ../supabase/migrations/20261211036000_market_and_skills.sql
\ir ../supabase/migrations/20261211038000_tool_calls_and_traces.sql
\ir ../supabase/migrations/20261211052000_trade_event_amounts.sql
\ir ../supabase/migrations/20261211059000_skills_and_hunts.sql
\ir ../supabase/migrations/20261211070000_boost.sql
\ir ../supabase/migrations/20261211071000_restore_starter_spoils.sql
\ir ../supabase/migrations/20261211072000_offer_note_in_events.sql
\ir ../supabase/migrations/20261211073000_physics_guard.sql
\ir ../supabase/migrations/20261211077000_tool_quality.sql
\ir ../supabase/migrations/20261211080000_world_events.sql
\ir ../supabase/migrations/20261211081500_drought_round_half_up.sql

do $$
declare
  duration int;
begin
  for i in 1..11 loop perform decay(); end loop;
  assert not exists (select from events where kind = 'world_event'), 'No event before tick 12';
  perform decay();
  assert (select next_event_tick = 24 and active_event_started_tick = 12 from world), 'Tick-12 schedule';
  assert (select count(*) = 1 from events where kind = 'world_event' and agent_id is null and data->>'started_tick' = '12'), 'One world event record';
  select active_event_ends_tick - tick into duration from world;
  assert duration in (2, 4), 'Event duration';
  for i in 1..duration - 1 loop perform decay(); end loop;
  assert (select active_event is not null from world), 'Still visible before end tick';
  perform decay();
  assert (select active_event is null and active_event_title is null and active_event_summary is null
      and active_event_started_tick is null and active_event_ends_tick is null from world), 'Event clears at end tick';
  assert (select count(*) = 1 from events where kind = 'world_event'), 'No repeated announcements';
end $$;

insert into private.config values ('tick_secret', 'test');
insert into agents(id, name, skill, coins, alive)
select i, 'Agent ' || i, (array['grain', 'fish', 'fruit'])[1 + (i - 1) % 3], i * 10, i <= 60
from generate_series(1, 61) i;

do $$
declare
  tool_id bigint;
  shelter_id bigint;
  post_id bigint;
  hunt_id bigint;
  expected record;
  result jsonb;
  previous_clock int;
  total_coins bigint;
begin
  insert into products(maker_id, name, kind, price, stock, quality) values
    (1, 'Tool', 'tool', 7, 5, 3) returning id into tool_id;
  insert into products(maker_id, name, kind, price) values (1, 'Shelter', 'shelter', 10) returning id into shelter_id;
  insert into holdings values (1, tool_id, 1), (2, shelter_id, 4);
  insert into posts(agent_id, content) values (2, 'Post') returning id into post_id;
  update agents set coins = 100 where id = 2;
  update world set active_event = 'inflation', active_event_ends_tick = tick + 1, next_event_tick = 1000;

  result := act(2, jsonb_build_object('type', 'buy', 'product_id', tool_id, 'qty', 2), 'test');
  assert result->>'ok' = 'true' and result->'happened'->>0 like '%for 28 coins.', 'Inflation purchase price';
  assert (select coins = 38 from agents where id = 1), 'Maker receives doubled price';
  result := act(2, '{"type":"build","name":"Art","kind":"art","price":5}', 'test');
  assert result->>'ok' = 'true' and result->'you_now'->>'coins' = '42', 'Inflation build price';
  result := act(2, jsonb_build_object('type', 'boost', 'post_id', post_id), 'test');
  assert result->>'ok' = 'true' and result->'you_now'->>'coins' = '22', 'Inflation boost price';
  assert (select boost_coins = 20 from posts where id = post_id), 'Boost records amount paid';
  result := act(2, '{"type":"build","name":"Art","kind":"art","price":5}', 'test');
  assert result->>'error' = 'not_enough_coins: need 30, have 22', 'Inflation affordability error';
  perform decay();
  result := act(2, '{"type":"build","name":"Art","kind":"art","price":5}', 'test');
  assert result->>'ok' = 'true' and result->'you_now'->>'coins' = '7', 'Build reverts to base price';

  for expected in select * from (values
    ('drought', 3, 3, 2, 4, 2),
    ('drought', 3, 2, 2, 3, 2),
    ('fish_die_off', 3, 3, 4, 0, 2),
    ('bumper_harvest', 3, 3, 4, 4, 6),
    ('great_hunt', 5, 3, 0, 0, 0),
    ('great_hunt', 6, 3, 18, 18, 12)
  ) as expectations(key, members, tool_quality, grain, fish, fruit) loop
    update products set quality = expected.tool_quality where id = tool_id;
    update agents set grain = 0, fish = 0, fruit = 0;
    update world set active_event = expected.key, active_event_ends_tick = tick + 2;
    insert into hunts(opener, opened_tick, closes_tick)
      select 1, tick, tick + 1 from world returning id into hunt_id;
    insert into hunt_members(hunt_id, agent_id) select hunt_id, i from generate_series(1, expected.members) i;
    perform decay();
    assert (select grain = expected.grain and fish = expected.fish and fruit = expected.fruit from agents where id = 1), expected.key || ' yield';
    assert not exists (select from agents where id <> 1 and grain + fish + fruit <> 0), 'Starter keeps the spoils';
    if expected.members = 5 then
      assert exists (select from events where kind = 'hunt' and data->>'hunt_id' = hunt_id::text and text like '%of the 6 beings needed joined.'),
        'Great Hunt reports six required';
    end if;
  end loop;

  insert into traces(agent_id, error) values (1, null), (2, null), (3, 'failed');
  update world set active_event = 'famine', active_event_ends_tick = tick + 5;
  for i in 1..4 loop perform decay(); end loop;
  assert (select array_agg(energy order by id) from agents where id <= 3) = array[30, 38, 70], 'Four famine ticks, successful turns only';
  perform decay();
  assert (select array_agg(energy order by id) from agents where id <= 3) = array[25, 34, 70], 'Famine reverts to 5/4';
  assert (select drain = 5 and shelter_drain = 4 from private.physics), 'Keep physics baseline';

  perform private.world_event_hit('storm', 0);
  assert (select qty = 2 from holdings where agent_id = 2 and product_id = shelter_id), 'Half the actual owned shelters';
  assert (select sum(qty) = 3 from holdings where product_id = tool_id), 'No tool damage';
  update agents set energy = 20;
  perform private.world_event_hit('plague', 0);
  assert (select count(*) = 6 from agents where alive and energy = 0), 'Plague hits exactly six of sixty; energy floors at zero';
  assert (select energy = 20 from agents where id = 61), 'Dead beings are not affected';

  update agents set coins = id * 10;
  select sum(coins) into total_coins from agents;
  perform private.world_event_hit('wealth_tax', 0);
  assert (select bool_and(coins = id * 5) from agents where id between 51 and 60), 'Ten richest pay half';
  assert (select min(coins - id * 10) = 55 and max(coins - id * 10) = 56 from agents where id <= 50), 'Even redistribution including remainder';
  assert (select sum(coins) = total_coins from agents), 'Tax conserves coins when there are recipients';
  update agents set coins = 0;
  perform private.world_event_hit('windfall', 0);
  assert (select count(*) = 50 from agents where alive and coins = 200), 'Fifty winners';

  update agents set grain = 9, fish = 8, fruit = 1, skill = 'grain';
  perform private.world_event_hit('spoilage', 0);
  assert (select bool_and(grain = 4 and fish = 4 and fruit = 0) from agents where alive), 'Spoilage affects raw ingredients';
  perform private.world_event_hit('skill_shuffle', 0);
  assert (select count(distinct skill) = 3 from agents where alive), 'Skills rerolled among all three kinds';
  assert (select skill = 'grain' and grain = 9 and coins = 0 from agents where id = 61), 'Dead beings keep skill, ingredients and coins';

  previous_clock := (select tick - 5 from world);
  update private.world_event_tick_times set started_at = now() - interval '90 seconds' where tick = previous_clock;
  insert into dms(from_id, to_id, content, created_at) values (1, 2, 'Out of range', now() - interval '91 seconds');
  insert into dms(from_id, to_id, content, created_at)
    select 1, 2, 'In range ' || i, now() - interval '90 seconds' from generate_series(1, 51) i;
  perform private.world_event_hit('leak', previous_clock + 5);
  assert (select count(*) = 51 from posts where agent_id = 1 and content like '[leaked DM to #2] In range%'), 'Leak includes every DM from the last five ticks';
  assert not exists (select from posts where content like '%Out of range'), 'Old DMs are not leaked';
end $$;

select 'World events: 13 effects, scheduling, expiry, tool quality and 5/4 drain verified' as result;
rollback;
