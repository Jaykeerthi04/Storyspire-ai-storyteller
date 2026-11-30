-- Atomic per-user, per-day quotas for authenticated Edge Function calls.
CREATE TABLE IF NOT EXISTS public.ai_generation_rate_limits (
  user_id uuid NOT NULL,
  period_start date NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')::date),
  action text NOT NULL CHECK (action IN ('story', 'image', 'image-brief')),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (user_id, period_start, action)
);

ALTER TABLE public.ai_generation_rate_limits ENABLE ROW LEVEL SECURITY;

-- No table policies: callers can only consume quota through the constrained RPC.
CREATE OR REPLACE FUNCTION public.consume_ai_generation_quota(p_action text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  quota_limit integer;
  allowed boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  quota_limit := CASE p_action
    WHEN 'story' THEN 20
    WHEN 'image' THEN 40
    WHEN 'image-brief' THEN 40
    ELSE NULL
  END;

  IF quota_limit IS NULL THEN
    RAISE EXCEPTION 'unsupported quota action';
  END IF;

  INSERT INTO public.ai_generation_rate_limits (user_id, period_start, action, request_count)
  VALUES (auth.uid(), (now() AT TIME ZONE 'utc')::date, p_action, 1)
  ON CONFLICT (user_id, period_start, action)
  DO UPDATE SET request_count = public.ai_generation_rate_limits.request_count + 1
  WHERE public.ai_generation_rate_limits.request_count < quota_limit
  RETURNING true INTO allowed;

  RETURN COALESCE(allowed, false);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_generation_quota(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_ai_generation_quota(text) TO authenticated;
