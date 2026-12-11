-- food_supply in meal equivalents: living agents' food + half their ingredients (2 ingredients cook 1 food).
create or replace function public.snapshot_society() returns void
language sql security definer set search_path = public as $$
  with a as (select coins, food, grain + fish + fruit ingr, row_number() over (order by coins desc) rk, count(*) over () n, sum(coins) over () tot from agents where alive),
  g as (select coalesce(sum((2*rn - n - 1) * coins)::float / nullif(n * sum(coins), 0), 0) gini from (select coins, row_number() over (order by coins) rn, count(*) over () n from agents where alive) x group by n)
  insert into society_snapshots(run_started_at, agents_alive, total_coins, top_10_share, gini, food_supply)
  select (select started_at from world where id = 1),
    (select count(*) from a), (select coalesce(sum(coins),0) from a),
    (select coalesce(sum(coins) filter (where rk <= greatest(1, ceil(n * 0.1)))::float / nullif(max(tot),0), 0) from a),
    coalesce((select gini from g), 0),
    (select coalesce(sum(food),0) + coalesce(sum(ingr),0) / 2 from a);
$$;
