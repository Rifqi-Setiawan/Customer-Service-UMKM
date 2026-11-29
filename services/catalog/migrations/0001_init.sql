CREATE TABLE products (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  price_rupiah    integer NOT NULL CHECK (price_rupiah > 0),
  kind            text NOT NULL CHECK (kind IN ('ready', 'preorder')),
  lead_days       integer NOT NULL CHECK (lead_days >= 0),
  daily_capacity  integer NOT NULL DEFAULT 0 CHECK (daily_capacity >= 0),
  active          boolean NOT NULL DEFAULT true,
  stock_on_hand   integer NOT NULL DEFAULT 0 CHECK (stock_on_hand >= 0),
  stock_reserved  integer NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  -- Pertahanan terakhir: database menolak stok minus walau kode aplikasinya keliru.
  CHECK (stock_reserved <= stock_on_hand),
  CHECK ((kind = 'ready' AND lead_days = 0) OR (kind = 'preorder' AND lead_days >= 1))
);

CREATE TABLE daily_capacity (
  product_id  text NOT NULL REFERENCES products (id),
  date        date NOT NULL,
  capacity    integer NOT NULL CHECK (capacity >= 0),
  reserved    integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  PRIMARY KEY (product_id, date),
  CHECK (reserved <= capacity)
);

CREATE TABLE reservations (
  order_id     uuid PRIMARY KEY,
  status       text NOT NULL CHECK (status IN ('held', 'released', 'committed')),
  pickup_date  date,
  fingerprint  text,
  items        jsonb NOT NULL DEFAULT '[]',
  created_at   timestamptz NOT NULL DEFAULT now()
);
