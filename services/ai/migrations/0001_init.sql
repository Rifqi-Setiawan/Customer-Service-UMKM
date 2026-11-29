CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE documents (
  id         text PRIMARY KEY,
  source     text NOT NULL CHECK (source IN ('store', 'product')),
  title      text NOT NULL,
  content    text NOT NULL,
  embedding  vector NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usage_daily (
  day      date PRIMARY KEY,
  tokens   integer NOT NULL DEFAULT 0,
  requests integer NOT NULL DEFAULT 0
);
