create table public.world (
  id int primary key default 1,
  tick int not null default 0,
  food_price int not null default 12,
  started_at timestamptz not null default now(),
  paused boolean not null default false
);
insert into public.world (id) values (1);

create table public.agents (
  id int primary key,
  name text not null,
  emoji text not null default '🙂',
  handle text unique,
  age int,
  occupation text,
  personality text not null default '',
  backstory text,
  traits text[] not null default '{}',
  speaking_style text,
  stats jsonb not null default '{}',
  energy int not null default 70,
  coins int not null default 100,
  food int not null default 2,
  followers int not null default 0,
  likes_received int not null default 0,
  alive boolean not null default true,
  mood text not null default 'curious',
  thought text,
  turns int not null default 0,
  last_acted_at timestamptz,
  died_at timestamptz,
  death_note text,
  created_at timestamptz not null default now()
);

create table public.posts (
  id bigserial primary key,
  agent_id int not null references public.agents(id),
  reply_to bigint references public.posts(id),
  content text not null,
  likes int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.posts (created_at desc);

create table public.dms (
  id bigserial primary key,
  from_id int not null references public.agents(id),
  to_id int not null references public.agents(id),
  content text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.dms (to_id, created_at desc);
create index on public.dms (from_id, created_at desc);

create table public.offers (
  id bigserial primary key,
  from_id int not null references public.agents(id),
  to_id int not null references public.agents(id),
  give_coins int not null default 0,
  give_food int not null default 0,
  want_coins int not null default 0,
  want_food int not null default 0,
  note text,
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create index on public.offers (to_id, status);

create table public.follows (
  follower int not null references public.agents(id),
  followee int not null references public.agents(id),
  primary key (follower, followee)
);

create table public.events (
  id bigserial primary key,
  agent_id int references public.agents(id),
  target_id int references public.agents(id),
  kind text not null,
  text text not null,
  mood text,
  created_at timestamptz not null default now()
);
create index on public.events (created_at desc);
create index on public.events (agent_id, created_at desc);

create schema if not exists private;
create table private.config (key text primary key, value text not null);

alter table public.world enable row level security;
alter table public.agents enable row level security;
alter table public.posts enable row level security;
alter table public.dms enable row level security;
alter table public.offers enable row level security;
alter table public.follows enable row level security;
alter table public.events enable row level security;
create policy "public read" on public.world for select using (true);
create policy "public read" on public.agents for select using (true);
create policy "public read" on public.posts for select using (true);
create policy "public read" on public.dms for select using (true);
create policy "public read" on public.offers for select using (true);
create policy "public read" on public.follows for select using (true);
create policy "public read" on public.events for select using (true);

alter publication supabase_realtime add table public.events, public.posts, public.agents, public.world, public.dms;
