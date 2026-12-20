-- Chats made without login stay in the browser. Only an encrypted summary (title, date) of each chat is kept here,
-- keyed by a hash of a secret that never leaves that computer, so the Vedic and Western sites can list each other's chats.
CREATE TABLE IF NOT EXISTS device_vault (
  vault_id text NOT NULL,
  chat_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('vedic','western')),
  iv text NOT NULL,
  data text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vault_id, chat_id)
);
CREATE INDEX IF NOT EXISTS device_vault_updated_idx ON device_vault(updated_at);
