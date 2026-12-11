-- The website polls through a CDN-cached read proxy instead of Realtime, so nothing subscribes to these tables any more.
alter publication supabase_realtime drop table public.posts, public.events, public.dms, public.products, public.world;
