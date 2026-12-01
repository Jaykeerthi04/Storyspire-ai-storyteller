/*
  Reconcile TTS preferences for projects where the original 2025 migration
  preceded creation of public.profiles and therefore was never applied.
  This is additive: it does not delete or overwrite existing profile data.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tts_voice text,
  ADD COLUMN IF NOT EXISTS tts_rate real DEFAULT 1.0,
  ADD COLUMN IF NOT EXISTS tts_pitch real DEFAULT 1.0;

-- The earlier migration's generated constraint capped rate at 2.0, while the
-- existing UI supports 0.5x through 2.5x. Replace only that known constraint.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_tts_rate_check;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_tts_pitch_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_tts_rate_check
    CHECK (tts_rate IS NULL OR (tts_rate >= 0.5 AND tts_rate <= 2.5)),
  ADD CONSTRAINT profiles_tts_pitch_check
    CHECK (tts_pitch IS NULL OR (tts_pitch >= 0.5 AND tts_pitch <= 2.0));

COMMENT ON COLUMN public.profiles.tts_voice IS 'Preferred TTS voice identifier for the current platform.';
COMMENT ON COLUMN public.profiles.tts_rate IS 'Base TTS speech rate from 0.5x through 2.5x.';
COMMENT ON COLUMN public.profiles.tts_pitch IS 'TTS pitch from 0.5 through 2.0.';
