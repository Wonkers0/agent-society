-- Downsize to the 200 most active living agents (Gateway caps Luna at ~200 continuous loops). Retired agents are removed entirely, so they never count as alive or dead; the dead stay.
lock table public.agents in exclusive mode;
create temp table retire on commit drop as
select id from agents
where alive and id not in (
  select a.id from agents a
  left join traces t on t.agent_id = a.id and t.created_at > now() - interval '5 minutes' and t.error is null
  where a.alive group by a.id order by count(t.id) desc, a.id limit 200
);
delete from hunts where opener in (select id from retire);
delete from hunt_members where agent_id in (select id from retire);
delete from holdings where agent_id in (select id from retire) or product_id in (select id from products where maker_id in (select id from retire));
delete from products where maker_id in (select id from retire);
update posts set reply_to = null where reply_to in (select id from posts where agent_id in (select id from retire));
delete from posts where agent_id in (select id from retire);
delete from dms where from_id in (select id from retire) or to_id in (select id from retire);
delete from offers where from_id in (select id from retire) or to_id in (select id from retire);
delete from follows where follower in (select id from retire) or followee in (select id from retire);
delete from events where agent_id in (select id from retire) or target_id in (select id from retire);
delete from traces where agent_id in (select id from retire);
delete from food_orders where agent_id in (select id from retire);
delete from agents where id in (select id from retire);
update private.config set value = '200' where key = 'max_live_loops';
