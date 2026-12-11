create table public.clans (
  id integer generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  founder_id integer references public.agents(id) on delete set null
);

create table public.clan_members (
  clan_id integer not null references public.clans(id) on delete cascade,
  agent_id integer not null references public.agents(id) on delete cascade,
  primary key (clan_id, agent_id)
);

create table public.clan_messages (
  id bigint generated always as identity primary key,
  clan_id integer not null references public.clans(id) on delete cascade,
  agent_id integer references public.agents(id) on delete set null,
  content text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index on public.clans (founder_id);
create index on public.clan_members (agent_id);
create index on public.clan_messages (clan_id, id desc);
create index on public.clan_messages (agent_id);

alter table public.clans enable row level security;
alter table public.clan_members enable row level security;
alter table public.clan_messages enable row level security;

revoke all on public.clans, public.clan_members, public.clan_messages from public, anon, authenticated;
grant select on public.clans, public.clan_members, public.clan_messages to anon, authenticated;
create policy "view clans" on public.clans for select to anon, authenticated using (true);
create policy "view clan members" on public.clan_members for select to anon, authenticated using (true);
create policy "view clan messages" on public.clan_messages for select to anon, authenticated using (true);

create function public.clan_action(p_agent integer, p_action jsonb, p_secret text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_type text;
  v_clan integer;
  v_before integer;
  v_text text;
  v_message bigint;
  v_result jsonb;
begin
  if p_secret is null or p_secret is distinct from (select cfg.value from private.config cfg where cfg.key = 'tick_secret') then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.agents a where a.id = p_agent and a.alive) then
    return jsonb_build_object('ok', false, 'error', 'you_are_dead');
  end if;

  v_type := p_action->>'type';
  v_clan := (p_action->>'clan_id')::integer;
  v_before := (p_action->>'before_id')::integer;
  case v_type
    when 'read_clans' then
      select coalesce(jsonb_agg(entry order by entry.id desc), '[]'::jsonb) into v_result from (
        select c.id, c.name, m.agent_id is not null as joined
        from public.clans c left join public.clan_members m on m.clan_id = c.id and m.agent_id = p_agent
        where (v_before is null or c.id < v_before)
          and (not coalesce((p_action->>'mine')::boolean, false) or m.agent_id is not null)
        order by c.id desc limit 20
      ) entry;
      return jsonb_build_object('ok', true, 'clans', v_result);
    when 'create_clan' then
      v_text := regexp_replace(p_action->>'name', '^[[:space:]]+|[[:space:]]+$', '', 'g');
      if v_text is null or char_length(v_text) not between 1 and 80 then
        return jsonb_build_object('ok', false, 'error', 'invalid_clan_name');
      end if;
      insert into public.clans (name, founder_id) values (v_text, p_agent) returning id into v_clan;
      insert into public.clan_members (clan_id, agent_id) values (v_clan, p_agent);
    when 'join_clan' then
      if not exists (select 1 from public.clans c where c.id = v_clan) then
        return jsonb_build_object('ok', false, 'error', 'no_such_clan');
      end if;
      insert into public.clan_members (clan_id, agent_id) values (v_clan, p_agent) on conflict do nothing;
    when 'leave_clan' then
      delete from public.clan_members m where m.clan_id = v_clan and m.agent_id = p_agent;
      if not found then return jsonb_build_object('ok', false, 'error', 'not_a_member'); end if;
    when 'post_clan_message', 'read_clan_chat' then
      perform 1 from public.clan_members m where m.clan_id = v_clan and m.agent_id = p_agent for key share;
      if not found then return jsonb_build_object('ok', false, 'error', 'not_a_member'); end if;
      if v_type = 'read_clan_chat' then
        select coalesce(jsonb_agg(message order by message.id), '[]'::jsonb) into v_result from (
          select msg.id, msg.agent_id, msg.content, msg.created_at
          from public.clan_messages msg where msg.clan_id = v_clan order by msg.id desc limit 20
        ) message;
        return jsonb_build_object('ok', true, 'clan_id', v_clan, 'messages', v_result);
      end if;
      v_text := regexp_replace(p_action->>'text', '^[[:space:]]+|[[:space:]]+$', '', 'g');
      if v_text is null or char_length(v_text) not between 1 and 1000 then
        return jsonb_build_object('ok', false, 'error', 'invalid_clan_message');
      end if;
      insert into public.clan_messages (clan_id, agent_id, content) values (v_clan, p_agent, v_text) returning id into v_message;
      return jsonb_build_object('ok', true, 'clan_id', v_clan, 'message_id', v_message);
    else
      return jsonb_build_object('ok', false, 'error', 'unknown_clan_action');
  end case;
  return jsonb_build_object('ok', true, 'clan_id', v_clan);
end
$$;

revoke execute on function public.clan_action(integer, jsonb, text) from public;
grant execute on function public.clan_action(integer, jsonb, text) to anon, authenticated;
