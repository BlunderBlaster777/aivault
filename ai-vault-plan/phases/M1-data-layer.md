# M1 — Data Layer (Neon)

**Duration:** 1 week
**Depends on:** M0 exit criteria met
**Blocks:** M2

**Goal:** Reliable, queryable yield state for Base venues. Zero custody exposure — this entire phase is read-only infrastructure.

---

## Repo scope for this phase

```
db/
  migrations/
    001_yield_snapshots.sql
    002_market_signals.sql
  src/client.ts
workers/data-collector/
  src/
    index.ts              # cron: */5 * * * *
    sources/
      aave.ts
      morpho.ts
      defillama.ts
      signals.ts
    normalize.ts
  wrangler.toml
packages/shared/
  src/types.ts             # YieldSnapshot, MarketSignal — define these now, used by every later phase
```

---

## Shared types to define now (`packages/shared/src/types.ts`)

```typescript
export type ChainId = 8453 | 42161; // Base | Arbitrum (Arbitrum added in M6)
export type Venue = 'aave-v3' | 'morpho';
export type Asset = 'USDC';

export interface YieldSnapshot {
  chainId: ChainId;
  venue: Venue;
  marketId: string;        // pool/market address, checksummed
  asset: Asset;
  supplyApy: number;       // decimal, e.g. 0.0412
  totalSupplied: bigint;
  totalBorrowed: bigint | null;
  utilization: number | null;
  blockNumber: bigint;
  source: 'onchain' | 'defillama';
  observedAt: Date;
}

export interface MarketSignal {
  chainId: ChainId | null;
  venue: Venue | null;
  kind: 'governance' | 'announcement' | 'incident' | 'incentive';
  title: string;
  body: string;            // UNTRUSTED — never reaches a tx-construction code path
  url: string | null;
  publishedAt: Date;
}
```

---

## Neon schema

Use `@neondatabase/serverless` with the **pooled** connection string — the unpooled one will exhaust connections under cron concurrency.

### `001_yield_snapshots.sql`
```sql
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
```

### `002_market_signals.sql`
```sql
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
```

### `db/src/client.ts`
```typescript
import { neon } from '@neondatabase/serverless';

export function getDb(env: { DATABASE_URL: string }) {
  return neon(env.DATABASE_URL); // pooled connection string
}
```

### Why Postgres pays off immediately

This is your entire trap-detector, in one query — not writable this cleanly in a key-value store:

```sql
SELECT venue, market_id, supply_apy,
       AVG(supply_apy) OVER (
         PARTITION BY venue, market_id ORDER BY observed_at
         RANGE BETWEEN INTERVAL '7 days' PRECEDING AND CURRENT ROW
       ) AS apy_7d_avg,
       supply_apy - LAG(supply_apy, 12) OVER (
         PARTITION BY venue, market_id ORDER BY observed_at
       ) AS apy_1h_delta
FROM yield_snapshots
WHERE asset = 'USDC' AND chain_id = 8453;
```

---

## Worker implementation

### `workers/data-collector/wrangler.toml`
```toml
name = "data-collector"
main = "src/index.ts"
compatibility_date = "2026-01-01"

[triggers]
crons = ["*/5 * * * *"]

[vars]
CHAIN_ID = "8453"

# secrets (wrangler secret put): DATABASE_URL, BASE_RPC_URL
```

### `src/index.ts` — orchestration signature
```typescript
export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const [aave, morpho, defillama] = await Promise.allSettled([
      fetchAaveSnapshot(env),
      fetchMorphoSnapshot(env),
      fetchDefillamaSnapshots(env),
    ]);
    // reconcile: prefer onchain, flag divergence > 20bps vs defillama
    // write all fulfilled results to yield_snapshots
    // log any rejected promise to a dead-letter table / alert
  },
};
```

### `src/sources/aave.ts`
```typescript
import type { PublicClient } from 'viem';

/**
 * Reads Aave v3 Base USDC reserve data via getReserveData().
 * Converts liquidityRate (ray, 1e27) to APY.
 */
export async function fetchAaveSnapshot(
  client: PublicClient,
  poolAddress: `0x${string}`,
  usdcAddress: `0x${string}`
): Promise<YieldSnapshot> {
  // ray liquidityRate -> APR: rate / 1e27. Convert to APY if compounding
  // matters at your snapshot cadence.
}
```

### `src/sources/morpho.ts`
```typescript
export async function fetchMorphoSnapshot(
  client: PublicClient,
  vaultAddress: `0x${string}`
): Promise<YieldSnapshot> {
  // reuse existing Morpho vault query logic from prior work
}
```

### `src/sources/signals.ts`
```typescript
/**
 * Pulls governance/announcement text into market_signals.
 * Sources: Aave governance forum RSS, Morpho blog/changelog, protocol
 * Discord webhooks if available.
 *
 * IMPORTANT: body is stored as-is and is UNTRUSTED. It must never be
 * parsed for addresses or instructions anywhere outside the read-only
 * context-injection step in M2's Gate 2. Do not write any code path here
 * or elsewhere that extracts an address from signal text.
 */
export async function fetchSignals(env: Env): Promise<MarketSignal[]>;
```

### `src/sources/defillama.ts`
Cross-check source. Compare against on-chain reads; flag any divergence > 20bps for investigation.

---

## Neon branch for backtesting (set this up now, used in M2)

```bash
neonctl branches create --name eval --parent main
```

All backtest/eval work in M2 points at the `eval` branch's connection string — never at `main`.

---

## Exit criteria

- [ ] 7 consecutive days of snapshots, < 1% gap rate
- [ ] On-chain vs. DefiLlama APY agree within 20bps ≥ 95% of the time
- [ ] Historical query for any 30-day window returns in < 200ms
- [ ] Neon branching demonstrated: replay a past day's state against the `eval` branch without touching `main`
- [ ] `market_signals` ingesting at least one real source (even if just one RSS feed to start)

**Next:** `M2-decision-engine.md`
