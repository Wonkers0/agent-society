-- Applied live (no restart). Realtime decoded every agents/traces write (8 KB convo, full prompts)
-- although no current client subscribes to them; the browser polls agents and new traces by id.
alter publication supabase_realtime drop table public.agents, public.holdings, public.food_orders, public.hunts, public.hunt_members, public.traces;

-- Run outside a transaction (CONCURRENTLY).
create index concurrently if not exists posts_boosted_until_tick_idx on public.posts (boosted_until_tick) where boosted_until_tick is not null;
create index concurrently if not exists events_kind_created_at_idx on public.events (kind, created_at desc);
