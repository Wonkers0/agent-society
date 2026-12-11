-- Guard: redefining public.decay() fails unless it keeps starter-takes-all spoils, success-only drain,
-- and the drain values in private.physics. To change drain, update private.physics in the same migration.
create table if not exists private.physics (id int primary key default 1 check (id = 1), drain int not null, shelter_drain int not null);
insert into private.physics (id, drain, shelter_drain) values (1, 5, 4)
  on conflict (id) do update set drain = excluded.drain, shelter_drain = excluded.shelter_drain;

create or replace function private.guard_physics() returns event_trigger language plpgsql as $$
declare src text; p private.physics;
begin
  if not exists (select 1 from pg_event_trigger_ddl_commands() where object_identity = 'public.decay()') then return; end if;
  select prosrc into src from pg_proc where oid = 'public.decay()'::regprocedure;
  select * into p from private.physics where id = 1;
  if src not like '%where id = h.opener%' then raise exception 'physics_guard: decay() must pay hunt spoils to the starter'; end if;
  if src not like '%t.error is null%' then raise exception 'physics_guard: decay() must drain only agents with a successful turn'; end if;
  if src not like '%then ' || p.shelter_drain || ' else ' || p.drain || ' end%' then
    raise exception 'physics_guard: decay() drain must be % (% with shelter); update private.physics in the same migration to change it', p.drain, p.shelter_drain;
  end if;
end $$;

drop event trigger if exists physics_guard;
create event trigger physics_guard on ddl_command_end when tag in ('CREATE FUNCTION') execute function private.guard_physics();
