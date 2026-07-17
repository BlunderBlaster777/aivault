import { neon } from '@neondatabase/serverless';
import type { YieldSnapshot, MarketSignal } from '@aidefimanager/shared';

export function getDb(env: { DATABASE_URL: string }) {
  return neon(env.DATABASE_URL); // pooled connection string
}

export type Sql = ReturnType<typeof getDb>;

export async function insertYieldSnapshots(sql: Sql, snapshots: YieldSnapshot[]): Promise<void> {
  for (const s of snapshots) {
    await sql`
      INSERT INTO yield_snapshots
        (chain_id, venue, market_id, asset, supply_apy, total_supplied, total_borrowed, utilization, block_number, source, observed_at)
      VALUES
        (${s.chainId}, ${s.venue}, ${s.marketId}, ${s.asset}, ${s.supplyApy},
         ${s.totalSupplied.toString()}, ${s.totalBorrowed?.toString() ?? null}, ${s.utilization},
         ${s.blockNumber.toString()}, ${s.source}, ${s.observedAt.toISOString()})
    `;
  }
}

// RSS/feed sources re-report the same items every tick until they age out of
// the feed's window; url is a natural unique key, so dedupe on it (see
// migration 006 — caught live, market_signals was accumulating a duplicate
// row per item per tick with no dedup at all).
export async function insertMarketSignals(sql: Sql, signals: MarketSignal[]): Promise<void> {
  for (const sig of signals) {
    await sql`
      INSERT INTO market_signals (chain_id, venue, kind, title, body, url, published_at)
      VALUES (${sig.chainId}, ${sig.venue}, ${sig.kind}, ${sig.title}, ${sig.body}, ${sig.url}, ${sig.publishedAt.toISOString()})
      ON CONFLICT (url) WHERE url IS NOT NULL DO NOTHING
    `;
  }
}

/**
 * Returns the closest price-per-share reading that's at least `minAgeMinutes`
 * old, not just the immediately-prior tick — see migration 003 for why (tick-to-
 * tick USDC rounding noise produces spurious APY spikes at 5-minute cadence).
 */
export async function getMorphoVaultStateBefore(
  sql: Sql,
  params: { chainId: number; marketId: string; minAgeMinutes: number }
): Promise<{ pricePerShare: number; observedAt: Date } | null> {
  const rows = await sql`
    SELECT price_per_share, observed_at
    FROM morpho_vault_state
    WHERE chain_id = ${params.chainId}
      AND market_id = ${params.marketId}
      AND observed_at <= now() - (${params.minAgeMinutes} || ' minutes')::interval
    ORDER BY observed_at DESC
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const row = rows[0] as { price_per_share: string; observed_at: string };
  return { pricePerShare: Number(row.price_per_share), observedAt: new Date(row.observed_at) };
}

export async function insertMorphoVaultState(
  sql: Sql,
  params: { chainId: number; marketId: string; pricePerShare: number; observedAt: Date }
): Promise<void> {
  await sql`
    INSERT INTO morpho_vault_state (chain_id, market_id, price_per_share, observed_at)
    VALUES (${params.chainId}, ${params.marketId}, ${params.pricePerShare}, ${params.observedAt.toISOString()})
  `;
}

/**
 * Dead-letter log for a rejected fetch/insert in the collector's per-tick
 * pipeline — per M1's orchestration spec ("log any rejected promise to a
 * dead-letter table"). Deliberately swallows its own failure (e.g. if the DB
 * itself is unreachable) rather than throwing — logging an error must never
 * become a new source of failure. Caller should still console.error as a
 * fallback so something is visible even if this insert itself fails.
 */
export async function insertCollectorError(
  sql: Sql,
  params: { source: string; message: string; stack?: string }
): Promise<void> {
  try {
    await sql`
      INSERT INTO collector_errors (source, message, stack)
      VALUES (${params.source}, ${params.message}, ${params.stack ?? null})
    `;
  } catch (e) {
    console.error('insertCollectorError itself failed:', e);
  }
}

export async function getYieldHistory(
  sql: Sql,
  params: { chainId: number; venue: string; marketId: string; sinceDays: number }
) {
  return sql`
    SELECT chain_id, venue, market_id, asset, supply_apy, total_supplied, total_borrowed, utilization, block_number, source, observed_at
    FROM yield_snapshots
    WHERE chain_id = ${params.chainId}
      AND venue = ${params.venue}
      AND market_id = ${params.marketId}
      AND observed_at >= now() - (${params.sinceDays} || ' days')::interval
    ORDER BY observed_at ASC
  `;
}
