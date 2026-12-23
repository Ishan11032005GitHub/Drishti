-- Daily social posts (one per IST day): calculated facts, copy, rendered media and per-platform results.
CREATE TABLE IF NOT EXISTS social_posts (
  day text PRIMARY KEY,
  data jsonb NOT NULL,
  image bytea,
  video bytea,
  status text NOT NULL DEFAULT 'draft',
  results jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
