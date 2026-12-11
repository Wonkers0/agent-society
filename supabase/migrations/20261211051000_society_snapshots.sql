-- Periodic society aggregates for /trends (pg_cron every 20s).

create table if not exists public.society_snapshots (
  run_started_at timestamptz not null, captured_at timestamptz not null default now(),
  agents_alive int, total_coins bigint, top_10_share double precision, gini double precision, food_supply bigint,
  primary key (run_started_at, captured_at));
alter table public.society_snapshots enable row level security;
drop policy if exists "anon read" on public.society_snapshots;
create policy "anon read" on public.society_snapshots for select using (true);
create or replace function public.snapshot_society() returns void
language sql security definer set search_path = public as $$
  with a as (select coins, food, row_number() over (order by coins desc) rk, count(*) over () n, sum(coins) over () tot from agents where alive),
  g as (select coalesce(sum((2*rn - n - 1) * coins)::float / nullif(n * sum(coins), 0), 0) gini from (select coins, row_number() over (order by coins) rn, count(*) over () n from agents where alive) x group by n)
  insert into society_snapshots(run_started_at, agents_alive, total_coins, top_10_share, gini, food_supply)
  select (select started_at from world where id = 1),
    (select count(*) from a), (select coalesce(sum(coins),0) from a),
    (select coalesce(sum(coins) filter (where rk <= greatest(1, ceil(n * 0.1)))::float / nullif(max(tot),0), 0) from a),
    coalesce((select gini from g), 0),
    (select food_stock from world where id = 1) + (select coalesce(sum(food),0) from a) + (select coalesce(sum(qty),0) from food_orders where status = 'open' and side = 'sell');
$$;
revoke execute on function public.snapshot_society() from public, anon, authenticated;
select public.snapshot_society();
select cron.schedule('society-snapshot', '20 seconds', $c$ select public.snapshot_society(); $c$);
