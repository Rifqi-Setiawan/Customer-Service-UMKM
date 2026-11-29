CREATE TABLE sellers (
  id            uuid PRIMARY KEY,
  username      text NOT NULL UNIQUE,
  password_hash text,
  role          text NOT NULL CHECK (role IN ('owner', 'demo'))
);

CREATE TABLE sessions (
  -- Hanya hash token yang disimpan: kebocoran database tidak memberi sesi yang bisa dipakai.
  token_hash text PRIMARY KEY,
  seller_id  uuid NOT NULL REFERENCES sellers (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions (expires_at);
