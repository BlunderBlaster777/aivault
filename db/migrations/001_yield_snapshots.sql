CREATE TABLE yield_snapshots (
  id             BIGSERIAL PRIMARY KEY,
  chain_id       INTEGER NOT NULL,
  venue          TEXT NOT NULL,
  market_id      TEXT NOT NULL,
  asset          TEXT NOT NULL,
  supply_apy     NUMERIC(10,6) NOT NULL,
  total_supplied NUMERIC(78,0) NOT NULL,
  total_borrowed NUMERIC(78,0),
  utilization    NUMERIC(6,5),
  block_number   BIGINT NOT NULL,
  source         TEXT NOT NULL CHECK (source IN ('onchain','defillama')),
  observed_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_yield_lookup ON yield_snapshots (chain_id, venue, asset, observed_at DESC);
CREATE INDEX idx_yield_time ON yield_snapshots USING BRIN (observed_at);
