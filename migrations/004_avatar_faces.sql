-- Simli face ids for the video-call astrologers, created once from faces/avatar/<persona>.jpg.
CREATE TABLE IF NOT EXISTS avatar_faces (
  provider text NOT NULL,
  persona text NOT NULL,
  face_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, persona)
);
