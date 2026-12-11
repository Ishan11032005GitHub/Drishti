ALTER TABLE consultations ADD COLUMN IF NOT EXISTS philosophy text NOT NULL DEFAULT 'vedic';
ALTER TABLE birth_profiles ADD COLUMN IF NOT EXISTS philosophy text NOT NULL DEFAULT 'vedic';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='consultations_philosophy_check') THEN
    ALTER TABLE consultations ADD CONSTRAINT consultations_philosophy_check CHECK (philosophy IN ('vedic','western'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='birth_profiles_philosophy_check') THEN
    ALTER TABLE birth_profiles ADD CONSTRAINT birth_profiles_philosophy_check CHECK (philosophy IN ('vedic','western'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS consultations_user_philosophy_idx ON consultations(user_id,philosophy,updated_at DESC);
