CREATE TABLE market_signals (
  id           BIGSERIAL PRIMARY KEY,
  chain_id     INTEGER,
  venue        TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('governance','announcement','incident','incentive')),
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,     -- UNTRUSTED, never reaches a tx target
  url          TEXT,
  published_at TIMESTAMPTZ NOT NULL,
  ingested_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_signals_recent ON market_signals (published_at DESC);
