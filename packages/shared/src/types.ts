export type ChainId = 8453 | 42161; // Base | Arbitrum (Arbitrum added in M6)
export type Venue = 'aave-v3' | 'morpho';
export type Asset = 'USDC';

export interface YieldSnapshot {
  chainId: ChainId;
  venue: Venue;
  marketId: string; // pool/market address, checksummed. Distinguishes individual Morpho vaults under venue='morpho'.
  asset: Asset;
  supplyApy: number; // decimal, e.g. 0.0412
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
  body: string; // UNTRUSTED — never reaches a tx-construction code path
  url: string | null;
  publishedAt: Date;
}
