-- Display names for accounts created from the Drishti landing page.
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name text;

-- One account, two bots: keep Vedic and Western chat histories apart.
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS app text NOT NULL DEFAULT 'vedic';
CREATE INDEX IF NOT EXISTS consultations_user_app_idx ON consultations(user_id, app, updated_at DESC);

-- The Western bot stores replies with role 'assistant'.
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_role_check;
ALTER TABLE messages ADD CONSTRAINT messages_role_check CHECK (role IN ('user','guide','assistant','system'));
