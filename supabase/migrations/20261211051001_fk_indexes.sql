CREATE INDEX IF NOT EXISTS posts_agent_id_id_idx ON public.posts (agent_id, id DESC);
CREATE INDEX IF NOT EXISTS posts_reply_to_idx ON public.posts (reply_to);
CREATE INDEX IF NOT EXISTS events_target_id_created_at_idx ON public.events (target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS traces_created_at_idx ON public.traces (created_at DESC);
CREATE INDEX IF NOT EXISTS offers_from_id_created_at_idx ON public.offers (from_id, created_at DESC);
