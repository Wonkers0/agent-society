-- Run in a disposable local cluster: pg_virtualenv psql -Xf scripts/tool-quality.test.sql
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

insert into private.config values ('tick_secret', 'test');
insert into agents(id, name, skill, coins) values
  (1, 'Lars', 'grain', 1000), (2, 'Jan', 'grain', 100),
  (3, 'Jo', 'fish', 100), (4, 'Lee', 'fruit', 100), (5, 'Kim', 'grain', 100);
insert into products(maker_id, name, kind, price, stock, builds)
  values (1, 'Legacy tool', 'tool', 10, 1, 1);

\ir ../supabase/migrations/20261211077000_tool_quality.sql

do $$
declare
  result jsonb;
  chosen products;
  hunt_id bigint;
begin
  perform setseed(0.42);
  for i in 1..30 loop
    result := act(1, jsonb_build_object('type', 'build', 'kind', 'tool', 'name', 'Tool ' || i, 'price', 10), 'test');
    if result->'ok' is distinct from 'true'::jsonb then raise exception 'Build failed: %', result; end if;
  end loop;
  if (select count(distinct quality) from products where name <> 'Legacy tool') <> 3
    or (select quality from products where name = 'Legacy tool') is distinct from 2 then
    raise exception 'New builds must vary at the same price and legacy tools must retain baseline quality';
  end if;

  select * into strict chosen from products where quality = 3 order by id limit 1;
  result := act(1, jsonb_build_object('type', 'build', 'kind', 'tool', 'name', chosen.name, 'price', 20), 'test');
  if result->'ok' is distinct from 'true'::jsonb or result->'happened'->>0 not like '%(tool, quality 3/3) to sell at 20 coins.' then
    raise exception 'Restock must report the same quality at the new price: %', result;
  end if;
  if not exists (select from products where id = chosen.id and quality = 3 and price = 20 and stock = 5) then
    raise exception 'Restock must preserve quality while updating price and stock';
  end if;

  result := act(3, jsonb_build_object('type', 'buy', 'product_id', chosen.id, 'qty', 2), 'test');
  if result->'ok' is distinct from 'true'::jsonb then raise exception 'Buy failed: %', result; end if;
  if not (agent_update(3, now(), 'test')->'owned' @> '[{"quality":3,"qty":2}]')
    or not (agent_update(1, now(), 'test')->'made' @> jsonb_build_array(jsonb_build_object('id', chosen.id, 'quality', 3))) then
    raise exception 'Inventory and maker state must show quality';
  end if;

  insert into holdings (agent_id, product_id, qty)
    select 2, id, 1 from products where name = 'Legacy tool';
  insert into holdings (agent_id, product_id, qty)
    select member.id, tool.id, 1 from (values (3), (4)) member(id)
      cross join (select id from products where quality = 1 order by id limit 1) tool;
  insert into products(maker_id, name, kind, price) values (1, 'Shelter', 'shelter', 10) returning id into chosen.id;
  insert into holdings (agent_id, product_id, qty) values (3, chosen.id, 1);
  insert into traces(agent_id, error) values (2, null), (3, null), (4, 'test error');

  result := act(2, '{"type":"start_hunt"}', 'test');
  if result->'ok' is distinct from 'true'::jsonb then raise exception 'Start hunt failed: %', result; end if;
  hunt_id := (result->>'hunt_id')::bigint;
  for i in 3..5 loop
    result := act(i, jsonb_build_object('type', 'join_hunt', 'hunt_id', hunt_id), 'test');
    if result->'ok' is distinct from 'true'::jsonb then raise exception 'Join hunt failed: %', result; end if;
  end loop;
  for i in 1..6 loop perform decay(); end loop;

  if not exists (select from agents where id = 2 and grain = 5 and fish = 4 and fruit = 2)
    or exists (select from agents where id <> 2 and grain + fish + fruit <> 0) then
    raise exception 'Only the opener gets spoils, using each member''s highest tool quality without stacking';
  end if;
  if (select array_agg(energy order by id) from agents) is distinct from array[70, 40, 46, 70, 70] then
    raise exception 'Recent successful turns must drain 5 energy per tick (4 with shelter), and other turns must not drain';
  end if;
end $$;

select 'Tool quality: build, restock, buy, inventory, spoils, and 5/4 drain verified' as result;
rollback;
