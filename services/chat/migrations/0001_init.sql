CREATE TABLE conversations (
  id         uuid PRIMARY KEY,
  buyer_id   text NOT NULL UNIQUE,
  mode       text NOT NULL CHECK (mode IN ('bot', 'human')),
  updated_at timestamptz NOT NULL
);
CREATE INDEX conversations_recent ON conversations (updated_at DESC);

CREATE TABLE messages (
  id              uuid PRIMARY KEY,
  -- Urutan pasti, walau dua pesan tercatat pada milidetik yang sama.
  seq             bigserial NOT NULL UNIQUE,
  conversation_id uuid NOT NULL REFERENCES conversations (id),
  role            text NOT NULL CHECK (role IN ('buyer', 'bot', 'seller', 'system')),
  content         text NOT NULL,
  draft_order_id  uuid,
  created_at      timestamptz NOT NULL
);
CREATE INDEX messages_by_conversation ON messages (conversation_id, seq);

-- Inbox: event yang sudah diproses, supaya pengiriman ganda tidak menulis pesan dua kali.
CREATE TABLE processed_events (
  event_id uuid PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE outbox (
  seq          bigserial PRIMARY KEY,
  envelope     jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (seq) WHERE published_at IS NULL;
