-- Additive migration, not in the original M1 spec. Needed to support computing
-- Morpho vault APY from share-price appreciation (see
-- workers/data-collector/src/sources/morpho.ts for the design rationale) without
-- overloading yield_snapshots with a column the other sources don't use.
--
-- Append-only (one row per cron tick, not upserted) so the APY calculation can
-- diff against a reading from well in the past (currently 24h, see index.ts's
-- MORPHO_APY_LOOKBACK_MINUTES) rather than the immediately-prior 5-minute
-- tick. USDC's 6-decimal precision makes tick-to-tick price-per-share
-- deltas noisy enough to produce spurious APY spikes — exactly the kind of
-- noise-driven trap M0 flagged as a real problem on Base. A wider lookback
-- trades some responsiveness for a materially more stable reading.
CREATE TABLE morpho_vault_state (
  id              BIGSERIAL PRIMARY KEY,
  chain_id        INTEGER NOT NULL,
  market_id       TEXT NOT NULL,
  price_per_share NUMERIC(30,18) NOT NULL,
  observed_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_morpho_vault_state_lookup ON morpho_vault_state (chain_id, market_id, observed_at DESC);
