-- Supabase Cron drives the society: every 20s wake 20 agents via the Vercel tick route.
select cron.schedule('society-tick', '20 seconds', $$
  select net.http_get(
    url := 'https://agent-society-personal-ae901e3e.vercel.app/api/tick?n=20&secret=' ||
      (select value from private.config where key = 'tick_secret'),
    timeout_milliseconds := 60000);
$$);
