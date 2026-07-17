-- Additive migration, not in the original M1 spec. yield_snapshots' spec-given
-- index (idx_yield_lookup, on chain_id/venue/asset/observed_at) doesn't cover
-- market_id, which is what getYieldHistory() actually filters by — asset is
-- always 'USDC' in v1 so it adds no real selectivity beyond chain_id+venue.
-- Not urgent at current data volume, but the M1 exit criterion is specifically
-- "historical query for any 30-day window returns in < 200ms," so the query
-- this worker will actually be checked against should have a matching index.
CREATE INDEX idx_yield_snapshots_market_lookup
  ON yield_snapshots (chain_id, venue, market_id, observed_at DESC);
