create or replace function public.refund_turn(p_agent int, p_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then raise exception 'forbidden'; end if;
  update agents set energy = energy + 6, turns = greatest(0, turns - 1) where id = p_agent and alive;
end $$;
revoke all on function public.refund_turn(int, text) from public;
grant execute on function public.refund_turn(int, text) to anon, authenticated;
update agents set energy = least(100, energy + 6*turns), turns = 0 where alive;
create extension if not exists pg_cron;
create extension if not exists pg_net;