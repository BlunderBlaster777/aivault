import type { YieldSnapshot, ChainId, Venue } from '@aidefimanager/shared';

interface DefillamaPoolMeta {
  chainId: ChainId;
  venue: Venue;
  marketId: string; // our internal identifier for this market — see note below
  defillamaPoolId: string;
}

interface DefillamaPoolResponse {
  data: Array<{ pool: string; apy: number | null; tvlUsd: number | null }>;
}

/**
 * Cross-check source. DefiLlama's pool IDs are their own UUIDs, not on-chain
 * addresses, so callers must supply the mapping from defillamaPoolId -> our
 * marketId (the on-chain address used in yield_snapshots.market_id) so rows
 * from both sources join on the same key. That mapping lives in constants.ts
 * once Morpho vault addresses are filled in (see MORPHO_USDC_VAULTS_BASE).
 */
export async function fetchDefillamaSnapshots(pools: DefillamaPoolMeta[]): Promise<YieldSnapshot[]> {
  const res = await fetch('https://yields.llama.fi/pools');
  if (!res.ok) throw new Error(`defillama pools fetch failed: ${res.status}`);
  const json = (await res.json()) as DefillamaPoolResponse;
  const byPoolId = new Map(json.data.map((p) => [p.pool, p]));

  const now = new Date();
  const snapshots: YieldSnapshot[] = [];
  for (const meta of pools) {
    const row = byPoolId.get(meta.defillamaPoolId);
    if (!row || row.apy === null) continue;
    snapshots.push({
      chainId: meta.chainId,
      venue: meta.venue,
      marketId: meta.marketId,
      asset: 'USDC',
      supplyApy: row.apy / 100,
      // DefiLlama's tvlUsd is USD dollars, not raw USDC base units (1e6) like the
      // on-chain source's totalSupplied. Since USDC is ~$1, this is a close proxy,
      // but don't diff this against on-chain totalSupplied without converting units.
      totalSupplied: row.tvlUsd !== null ? BigInt(Math.round(row.tvlUsd)) : 0n,
      totalBorrowed: null,
      utilization: null,
      blockNumber: 0n, // no block context for an off-chain source
      source: 'defillama',
      observedAt: now,
    });
  }
  return snapshots;
}
