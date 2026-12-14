DO $$ BEGIN CREATE EXTENSION IF NOT EXISTS vector; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'pgvector unavailable; knowledge embeddings disabled'; END $$;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),email text NOT NULL UNIQUE CHECK (email=lower(email)),password_hash text NOT NULL,role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','astrologer','admin')),status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE birth_profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,label text NOT NULL,encrypted_data jsonb NOT NULL,chart_data jsonb,chart_schema_version text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX birth_profiles_user_idx ON birth_profiles(user_id,updated_at DESC);
CREATE TABLE consultations (id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,profile_id uuid REFERENCES birth_profiles(id) ON DELETE SET NULL,title text NOT NULL,topic text,memory jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX consultations_user_idx ON consultations(user_id,updated_at DESC);
CREATE TABLE messages (id bigserial PRIMARY KEY,consultation_id uuid NOT NULL REFERENCES consultations(id) ON DELETE CASCADE,role text NOT NULL CHECK(role IN ('user','guide','system')),content text NOT NULL,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX messages_consultation_idx ON messages(consultation_id,created_at);
CREATE TABLE consent_records (id bigserial PRIMARY KEY,user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,consent_type text NOT NULL,granted boolean NOT NULL,policy_version text NOT NULL,ip_hash text,user_agent text,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE audit_logs (id bigserial PRIMARY KEY,actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,action text NOT NULL,resource_type text NOT NULL,resource_id text,request_id uuid NOT NULL,ip_hash text,metadata jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX audit_logs_created_idx ON audit_logs(created_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs(actor_user_id,created_at DESC);
CREATE TABLE reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,consultation_id uuid REFERENCES consultations(id) ON DELETE SET NULL,object_key text UNIQUE,content_type text NOT NULL,status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','ready','failed')),error text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='vector') THEN
    EXECUTE 'CREATE TABLE knowledge_chunks (id bigserial PRIMARY KEY,source_id text NOT NULL,content text NOT NULL,metadata jsonb NOT NULL DEFAULT ''{}''::jsonb,embedding vector(1536),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(source_id,content))';
    EXECUTE 'CREATE INDEX knowledge_chunks_embedding_idx ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)';
  ELSE
    EXECUTE 'CREATE TABLE knowledge_chunks (id bigserial PRIMARY KEY,source_id text NOT NULL,content text NOT NULL,metadata jsonb NOT NULL DEFAULT ''{}''::jsonb,embedding jsonb,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(source_id,content))';
  END IF;
  EXECUTE 'CREATE INDEX knowledge_chunks_metadata_idx ON knowledge_chunks USING gin(metadata)';
END $$;
