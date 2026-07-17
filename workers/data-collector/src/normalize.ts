import type { YieldSnapshot } from '@aidefimanager/shared';

export interface ApyDivergence {
  chainId: number;
  venue: string;
  marketId: string;
  onchainApy: number;
  defillamaApy: number;
  deltaBps: number;
}

/**
 * Matches onchain and defillama snapshots for the same market and flags any pair
 * that diverges by more than 20bps (the M1 exit-criteria threshold). Both sources'
 * snapshots are still written to yield_snapshots as separate rows — this function
 * only decides what gets flagged for investigation, it doesn't drop or merge rows.
 */
export function findDivergences(
  onchainSnapshots: YieldSnapshot[],
  defillamaSnapshots: YieldSnapshot[],
  thresholdBps = 20
): ApyDivergence[] {
  const defillamaByKey = new Map(
    defillamaSnapshots.map((s) => [`${s.chainId}:${s.venue}:${s.marketId}`, s])
  );

  const divergences: ApyDivergence[] = [];
  for (const onchain of onchainSnapshots) {
    const key = `${onchain.chainId}:${onchain.venue}:${onchain.marketId}`;
    const defillama = defillamaByKey.get(key);
    if (!defillama) continue;

    const deltaBps = Math.abs(onchain.supplyApy - defillama.supplyApy) * 10_000;
    if (deltaBps > thresholdBps) {
      divergences.push({
        chainId: onchain.chainId,
        venue: onchain.venue,
        marketId: onchain.marketId,
        onchainApy: onchain.supplyApy,
        defillamaApy: defillama.supplyApy,
        deltaBps,
      });
    }
  }
  return divergences;
}
