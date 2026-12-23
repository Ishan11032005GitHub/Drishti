-- Automated WhatsApp journeys: delayed jobs, one-time send keys, and STOP opt-outs (phone stored only as a hash).
CREATE TABLE IF NOT EXISTS automation_jobs (
  id text PRIMARY KEY,
  kind text NOT NULL,
  due_at timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS automation_jobs_due_idx ON automation_jobs(status, due_at);
CREATE TABLE IF NOT EXISTS automation_sent (key text PRIMARY KEY, sent_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS automation_optout (phone_hash text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
