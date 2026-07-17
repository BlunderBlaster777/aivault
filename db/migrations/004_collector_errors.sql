-- Additive migration, not in the original M1 spec. The orchestration sketch in
-- M1-data-layer.md explicitly calls for "log any rejected promise to a
-- dead-letter table / alert" — this was implemented as console.error only
-- until this audit caught the gap. A real table makes gap-rate/failure
-- diagnosis a SQL query instead of manually tailing Cloudflare logs across a
-- clock-aligned cron boundary (which is exactly what the DATABASE_URL/
-- BASE_RPC_URL BOM bug required during initial deployment verification).
CREATE TABLE collector_errors (
  id          BIGSERIAL PRIMARY KEY,
  source      TEXT NOT NULL,  -- 'aave' | 'morpho' | 'defillama' | 'signals' | 'config'
  message     TEXT NOT NULL,
  stack       TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_collector_errors_recent ON collector_errors (occurred_at DESC);
