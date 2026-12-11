-- Counter-offers: the recipient of an open offer closes it as 'countered' and sends new terms back to the original sender.
create or replace function public.do_counter(p_agent int, a jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o offers;
begin
  select * into o from offers where id = (a->>'offer_id')::bigint and to_id = p_agent for update;
  if o.id is null then raise exception 'no_such_offer_to_you: %', a->>'offer_id'; end if;
  if o.status <> 'open' then raise exception 'offer_not_open: %', o.status; end if;
  update offers set status = 'countered' where id = o.id;
  perform do_action(p_agent, jsonb_build_object('type', 'offer', 'to', o.from_id,
    'give_coins', a->'give_coins', 'give_food', a->'give_food', 'want_coins', a->'want_coins', 'want_food', a->'want_food',
    'text', coalesce(a->>'text', '') ));
end $$;
revoke execute on function public.do_counter(int, jsonb) from public, anon, authenticated;

create or replace function public.act(p_agent int, p_action jsonb, p_secret text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  before agents; after agents; v_ev bigint; v_post bigint; v_offer bigint; v_err text; r jsonb;
begin
  if p_secret is distinct from (select value from private.config where key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  select * into before from agents where id = p_agent;
  if not before.alive then return jsonb_build_object('ok', false, 'error', 'you_are_dead'); end if;
  select coalesce(max(id), 0) into v_ev from events;
  select coalesce(max(id), 0) into v_post from posts;
  select coalesce(max(id), 0) into v_offer from offers;
  begin
    if p_action->>'type' in ('food_order', 'fill_order', 'cancel_order') then
      perform do_order(p_agent, p_action);
    elsif p_action->>'type' = 'counter' then
      perform do_counter(p_agent, p_action);
    else
      perform do_action(p_agent, p_action);
    end if;
  exception when others then
    v_err := sqlerrm;
  end;
  select * into after from agents where id = p_agent;
  r := jsonb_build_object('ok', v_err is null);
  if v_err is not null then r := r || jsonb_build_object('error', v_err); end if;
  if v_err is null and p_action->>'type' = 'accept' then
    if (select status from offers where id = (p_action->>'offer_id')::bigint) = 'accepted' then
      r := r || jsonb_build_object('accepted', true, 'settled', true);
    else
      r := jsonb_build_object('ok', false, 'error', 'trade_failed_to_settle: one side could not pay', 'accepted', true, 'settled', false);
    end if;
  end if;
  r := r || jsonb_build_object(
    'happened', coalesce((select jsonb_agg(text order by id) from events where id > v_ev and agent_id = p_agent), '[]'::jsonb),
    'you_now', jsonb_build_object('energy', after.energy, 'food', after.food, 'coins', after.coins));
  if exists (select 1 from posts where id > v_post and agent_id = p_agent) then
    r := r || jsonb_build_object('post_id', (select max(id) from posts where id > v_post and agent_id = p_agent));
  end if;
  if exists (select 1 from offers where id > v_offer and from_id = p_agent) then
    r := r || jsonb_build_object('offer_id', (select max(id) from offers where id > v_offer and from_id = p_agent));
  end if;
  return r;
end $$;



