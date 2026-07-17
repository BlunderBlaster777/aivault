-- Additive migration, not in the original M1 spec. Caught live: signals.ts
-- re-fetches the RSS feed's "latest" window every 5 minutes and inserted every
-- item each time with no dedup, so market_signals accumulated a duplicate row
-- for every item on every tick it remained in the feed's window. url is a
-- natural unique key for a governance post; NULL urls (not expected from the
-- RSS source, but the type allows it) are excluded from the constraint since
-- Postgres unique indexes treat NULLs as distinct from each other anyway.
CREATE UNIQUE INDEX idx_market_signals_url ON market_signals (url) WHERE url IS NOT NULL;
