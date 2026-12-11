-- Agents have only a first name: drop surnames from names and handles, and rewrite stored text that carries a full name or old handle.
lock table public.agents in exclusive mode;
create temp table nm on commit drop as
select id, name as old_name, split_part(name, ' ', 1) as new_name, handle as old_handle, lower(split_part(name, ' ', 1)) || id as new_handle from public.agents;
update public.agents a set name = nm.new_name, handle = nm.new_handle from nm where nm.id = a.id;
create temp table rx on commit drop as
select string_agg(regexp_replace(old_name, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '|' order by length(old_name) desc) as names,
       string_agg(old_handle, '|' order by length(old_handle) desc) as handles
from nm where old_name like '% %' or old_handle is not null;
create or replace function pg_temp.fix(t text) returns text language plpgsql as $$
declare r record; o text := t;
begin
  if t is null then return t; end if;
  for r in select old_name, new_name from nm where old_name like '% %' and strpos(o, old_name) > 0 loop o := replace(o, r.old_name, r.new_name); end loop;
  for r in select old_handle, new_handle from nm where old_handle is not null and strpos(o, '@' || old_handle) > 0 order by length(old_handle) desc loop o := replace(o, '@' || r.old_handle, '@' || r.new_handle); end loop;
  return o;
end $$;
update public.events set text = pg_temp.fix(text) where text ~ (select names from rx) or text ~ ('@(' || (select handles from rx) || ')');
update public.posts set content = pg_temp.fix(content) where content ~ (select names from rx) or content ~ ('@(' || (select handles from rx) || ')');
update public.dms set content = pg_temp.fix(content) where content ~ (select names from rx) or content ~ ('@(' || (select handles from rx) || ')');
update public.products set name = pg_temp.fix(name), description = pg_temp.fix(description) where name ~ (select names from rx) or description ~ (select names from rx);
update public.offers set note = pg_temp.fix(note) where note ~ (select names from rx);
update public.agents set thought = pg_temp.fix(thought) where thought ~ (select names from rx);
update public.agents set convo = pg_temp.fix(convo::text)::jsonb where convo::text ~ (select names from rx) or convo::text ~ ('@(' || (select handles from rx) || ')');
