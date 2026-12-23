-- WhatsApp conversations with Drishti. id is a salted hash of the sender's number; the number itself is not stored.
CREATE TABLE IF NOT EXISTS whatsapp_conversations (
  id text PRIMARY KEY,
  data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS whatsapp_conversations_updated_idx ON whatsapp_conversations(updated_at);
