\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create publication supabase_realtime;
\ir ../supabase/migrations/20261211025918_schema.sql
\ir ../supabase/migrations/20261211077901_clans.sql

insert into private.config values ('tick_secret', 'test');
insert into public.agents (id, name, alive) values (1, 'Lee', true), (2, 'Kim', true), (3, 'Jo', false);

set local role anon;
do $$
declare
  v_id integer;
  v_other integer;
  v_result jsonb;
begin
  begin
    perform public.clan_action(1, '{"type":"create_clan","name":"Forbidden"}', null);
    raise exception 'Missing secret accepted';
  exception when raise_exception then
    if sqlerrm <> 'forbidden' then raise; end if;
  end;
  begin
    insert into public.clans (name) values ('Direct write');
    raise exception 'Anonymous direct write accepted';
  exception when insufficient_privilege then
    null;
  end;
  if public.clan_action(3, '{"type":"create_clan","name":"Dead agent"}', 'test')->>'error' is distinct from 'you_are_dead'
     or public.clan_action(1, '{"type":"create_clan","name":"  "}', 'test')->>'error' is distinct from 'invalid_clan_name' then
    raise exception 'Invalid clan creation accepted';
  end if;

  v_result := public.clan_action(1, '{"type":"create_clan","name":"  River Team  "}', 'test');
  v_id := (v_result->>'clan_id')::integer;
  if v_result->>'ok' is distinct from 'true' or v_result ? 'error'
     or not exists (select 1 from public.clans c where c.id = v_id and c.name = 'River Team' and c.founder_id = 1)
     or not exists (select 1 from public.clan_members m where m.clan_id = v_id and m.agent_id = 1) then
    raise exception 'Creation did not create a visible clan and join the founder: %', v_result;
  end if;
  v_other := (public.clan_action(1, '{"type":"create_clan","name":"Hill Team"}', 'test')->>'clan_id')::integer;
  v_result := public.clan_action(2, jsonb_build_object('type', 'read_clans', 'before_id', v_other), 'test');
  if v_result->'clans' is distinct from jsonb_build_array(jsonb_build_object('id', v_id, 'name', 'River Team', 'joined', false)) then
    raise exception 'Clan discovery returned wrong page or membership: %', v_result;
  end if;
  if public.clan_action(2, jsonb_build_object('type', 'read_clan_chat', 'clan_id', v_id), 'test')->>'error' is distinct from 'not_a_member'
     or public.clan_action(2, jsonb_build_object('type', 'post_clan_message', 'clan_id', v_id, 'text', 'Denied'), 'test')->>'error' is distinct from 'not_a_member' then
    raise exception 'Nonmember accessed chat';
  end if;

  v_result := public.clan_action(2, jsonb_build_object('type', 'join_clan', 'clan_id', v_id), 'test');
  if v_result->>'ok' is distinct from 'true' or v_result ? 'error' then raise exception 'Join failed: %', v_result; end if;
  v_result := public.clan_action(2, '{"type":"read_clans","mine":true}', 'test');
  if v_result->'clans' is distinct from jsonb_build_array(jsonb_build_object('id', v_id, 'name', 'River Team', 'joined', true)) then
    raise exception 'Joined clan was not listed: %', v_result;
  end if;
  if public.clan_action(2, jsonb_build_object('type', 'post_clan_message', 'clan_id', v_id, 'text', E'\t'), 'test')->>'error' is distinct from 'invalid_clan_message' then
    raise exception 'Whitespace message accepted';
  end if;
  v_result := public.clan_action(2, jsonb_build_object('type', 'post_clan_message', 'clan_id', v_id, 'text', 'Hello team'), 'test');
  if v_result->>'ok' is distinct from 'true' or v_result ? 'error'
     or not exists (select 1 from public.clan_messages m where m.id = (v_result->>'message_id')::bigint and m.clan_id = v_id and m.agent_id = 2) then
    raise exception 'Post failed or not publicly visible: %', v_result;
  end if;
  v_result := public.clan_action(1, jsonb_build_object('type', 'read_clan_chat', 'clan_id', v_id), 'test');
  if not coalesce(v_result->'messages' @> '[{"agent_id":2,"content":"Hello team"}]', false) then
    raise exception 'Clan member could not read message: %', v_result;
  end if;
  v_result := public.clan_action(1, jsonb_build_object('type', 'read_clan_chat', 'clan_id', v_other), 'test');
  if v_result->'messages' is distinct from '[]'::jsonb then raise exception 'Message leaked into another clan: %', v_result; end if;
  v_result := public.clan_action(2, jsonb_build_object('type', 'leave_clan', 'clan_id', v_id), 'test');
  if v_result->>'ok' is distinct from 'true' or exists (select 1 from public.clan_members m where m.clan_id = v_id and m.agent_id = 2)
     or public.clan_action(2, jsonb_build_object('type', 'read_clan_chat', 'clan_id', v_id), 'test')->>'error' is distinct from 'not_a_member' then
    raise exception 'Former member still has membership or chat access: %', v_result;
  end if;
end
$$;
rollback;
\echo Clan SQL integration passed.
