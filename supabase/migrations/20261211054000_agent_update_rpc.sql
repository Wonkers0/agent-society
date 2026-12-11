-- One RPC for everything an agent's update needs (was 8 REST reads per chunk).
create or replace function public.agent_update(p_agent int, p_since timestamptz, p_secret text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
    'owned', coalesce((select jsonb_agg(x) from (select h.qty, pr.name, pr.kind from holdings h join products pr on pr.id = h.product_id where h.agent_id = p_agent and h.qty > 0) x), '[]'),
    'made', coalesce((select jsonb_agg(x) from (select id, name, kind, price, stock from products where maker_id = p_agent order by id) x), '[]'),
    'replies', coalesce((select jsonb_agg(x) from (select r.id, r.agent_id, r.reply_to, r.content, r.likes from posts r
        where r.reply_to in (select id from posts where agent_id = p_agent order by id desc limit 50)
          and r.agent_id <> p_agent and r.created_at > p_since order by r.id desc limit 15) x), '[]')
  ) into v;
  return v;
end $$;
revoke execute on function public.agent_update(int, timestamptz, text) from public;
grant execute on function public.agent_update(int, timestamptz, text) to anon, authenticated, service_role;
