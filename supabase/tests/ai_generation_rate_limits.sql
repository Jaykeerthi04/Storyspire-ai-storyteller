-- Run against a local or disposable Supabase database after applying migrations.
BEGIN;

SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

DO $$
DECLARE
  attempt integer;
BEGIN
  FOR attempt IN 1..20 LOOP
    IF NOT public.consume_ai_generation_quota('story') THEN
      RAISE EXCEPTION 'story quota rejected request % before the configured limit', attempt;
    END IF;
  END LOOP;

  IF public.consume_ai_generation_quota('story') THEN
    RAISE EXCEPTION 'story quota allowed a request above the configured limit';
  END IF;
END;
$$;

ROLLBACK;
