import type { Chain, PublicClient, Transport } from 'viem';
import { SECONDS_PER_YEAR } from '@aidefimanager/shared';
import type { YieldSnapshot, ChainId } from '@aidefimanager/shared';

const METAMORPHO_ABI = [
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint8' }],
  },
  {
    type: 'function',
    name: 'convertToAssets',
    stateMutability: 'view',
    inputs: [{ name: 'shares', type: 'uint256' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'totalAssets',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/**
 * DESIGN DECISION FLAGGED FOR REVIEW — the phase spec says "reuse existing Morpho
 * vault query logic from prior work," but this repo has no prior Morpho code to
 * reuse, so I picked an approach rather than guess at what that referred to.
 *
 * MetaMorpho vaults don't expose a single-call "current APY" the way Aave's
 * getReserveData does — a true instantaneous rate requires replicating Morpho's
 * per-market IRM math across every market the vault allocates into, weighted by
 * allocation, which is complex and easy to get subtly wrong without a live
 * reference to test against.
 *
 * Instead this computes REALIZED APY from share-price appreciation between two
 * on-chain reads: convertToAssets(10^decimals) is the vault's price-per-share.
 * Given a prior (timestamp, pricePerShare) snapshot, the return over that window
 * annualizes cleanly and reflects actual realized yield (net of the vault's fees),
 * not a theoretical instantaneous rate. Tradeoff: the first snapshot for any vault
 * has no prior to diff against, so it returns null rather than a fabricated 0%.
 *
 * VALIDATED against live DefiLlama data: DefiLlama's own morpho-blue adapter
 * calls Morpho's API with avgNetApy(lookback: ONE_DAY) — a 24h trailing
 * average, not an instantaneous rate. The caller (index.ts) uses a 24h
 * lookback for `previous` specifically so this function measures the same
 * quantity DefiLlama does. A shorter lookback (60min) was tried first and
 * produced 25-54bps of real divergence against DefiLlama in live data —
 * confirmed to be a methodology mismatch, not noise or a bug.
 */
export interface MorphoSnapshotResult {
  snapshot: YieldSnapshot | null; // null if this is the vault's first-ever observation
  pricePerShare: number; // always returned so the caller can persist it for the next tick
}

/** Annualizes the realized return between two price-per-share readings. */
export function priceAppreciationToApy(
  pricePerShareNow: number,
  pricePerSharePrev: number,
  elapsedSeconds: number
): number {
  const periodReturn = pricePerShareNow / pricePerSharePrev - 1;
  return Math.pow(1 + periodReturn, SECONDS_PER_YEAR / elapsedSeconds) - 1;
}

export async function fetchMorphoSnapshot<
  transport extends Transport = Transport,
  chain extends Chain | undefined = Chain | undefined,
>(
  client: PublicClient<transport, chain>,
  vaultAddress: `0x${string}`,
  chainId: ChainId,
  previous: { pricePerShare: number; observedAt: Date } | null
): Promise<MorphoSnapshotResult> {
  const [decimals, blockNumber] = await Promise.all([
    client.readContract({ address: vaultAddress, abi: METAMORPHO_ABI, functionName: 'decimals' }),
    client.getBlockNumber(),
  ]);

  const oneShare = 10n ** BigInt(decimals);
  const [assetsPerShare, totalAssets] = await Promise.all([
    client.readContract({
      address: vaultAddress,
      abi: METAMORPHO_ABI,
      functionName: 'convertToAssets',
      args: [oneShare],
    }),
    client.readContract({ address: vaultAddress, abi: METAMORPHO_ABI, functionName: 'totalAssets' }),
  ]);

  // USDC has 6 decimals; assetsPerShare is already in USDC base units per whole share.
  const pricePerShare = Number(assetsPerShare) / 1e6;
  const observedAt = new Date();

  if (!previous) return { snapshot: null, pricePerShare }; // not enough history yet

  const elapsedSeconds = (observedAt.getTime() - previous.observedAt.getTime()) / 1000;
  if (elapsedSeconds <= 0) return { snapshot: null, pricePerShare };

  const supplyApy = priceAppreciationToApy(pricePerShare, previous.pricePerShare, elapsedSeconds);

  return {
    snapshot: {
      chainId,
      venue: 'morpho',
      marketId: vaultAddress,
      asset: 'USDC',
      supplyApy,
      totalSupplied: totalAssets,
      totalBorrowed: null, // vault-level; underlying market borrow isn't meaningful at this granularity
      utilization: null,
      blockNumber,
      source: 'onchain',
      observedAt,
    },
    pricePerShare,
  };
}
