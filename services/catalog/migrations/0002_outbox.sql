CREATE TABLE outbox (
  seq          bigserial PRIMARY KEY,
  envelope     jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (seq) WHERE published_at IS NULL;
