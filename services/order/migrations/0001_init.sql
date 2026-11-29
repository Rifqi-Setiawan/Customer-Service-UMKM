CREATE SEQUENCE order_code START 1;

CREATE TABLE orders (
  id               uuid PRIMARY KEY,
  code             text NOT NULL UNIQUE,
  buyer_id         text NOT NULL,
  buyer_name       text,
  status           text NOT NULL,
  kind             text NOT NULL,
  pickup_date      date NOT NULL,
  items            jsonb NOT NULL,
  total            integer NOT NULL,
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL,
  expires_at       timestamptz,
  version          integer NOT NULL,
  reserve_attempts integer NOT NULL DEFAULT 0,
  idempotency_key  text,
  UNIQUE (buyer_id, idempotency_key)
);
CREATE INDEX orders_by_buyer ON orders (buyer_id, created_at DESC);
CREATE INDEX orders_due ON orders (expires_at) WHERE status IN ('draft', 'awaiting_payment');
CREATE INDEX orders_reserving ON orders (updated_at) WHERE status = 'reserving';

CREATE TABLE outbox (
  seq          bigserial PRIMARY KEY,
  envelope     jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (seq) WHERE published_at IS NULL;
