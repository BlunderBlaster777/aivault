import type { ChainId } from './types.js';

export const CHAIN_ID_BASE: ChainId = 8453;

export const USDC_BASE: `0x${string}` = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

// Sourced from bgd-labs/aave-address-book (AaveV3Base.sol) and independently confirmed
// live on-chain via the free public Base RPC (mainnet.base.org): getReserveData(USDC)
// returns a real aToken (symbol "aBasUSDC") with an implied APR matching M0's backtest
// readings. See workers/data-collector/scripts/verify-addresses.mjs.
export const AAVE_V3_POOL_BASE: `0x${string}` = '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5';

/**
 * Morpho USDC vaults on Base, per the M0 decision to use a broad candidate set
 * (multiple curated vaults, not one fixed vault) rather than a single Morpho market.
 *
 * Sourced from Morpho's public GraphQL API (blue-api.morpho.org) and independently
 * verified on-chain via the free public Base RPC — each address confirmed to be a
 * real ERC4626 vault with asset() == USDC and totalAssets() matching DefiLlama's
 * reported TVL for the same pool (see verify-morpho-vaults.mjs). defillamaPoolId
 * lets the DefiLlama cross-check source join on the same market.
 *
 * Note: a third DefiLlama pool labeled STEAKUSDC (~$370M TVL, pool ba68527f) exists
 * but its on-chain address hasn't been identified/verified — left out rather than
 * guess. Worth resolving before deploy if AJ wants it included.
 */
export const MORPHO_USDC_VAULTS_BASE: Array<{
  label: string;
  address: `0x${string}`;
  defillamaPoolId: string;
}> = [
  {
    label: 'Gauntlet USDC Prime',
    address: '0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61',
    defillamaPoolId: 'e0672197-9f3e-4414-bca5-e6b4c90aa469',
  },
  {
    label: 'Steakhouse Prime USDC',
    address: '0xBEEFE94c8aD530842bfE7d8B397938fFc1cb83b2',
    defillamaPoolId: '7820bd3c-461a-4811-9f0b-1d39c1503c3f',
  },
  {
    label: 'Steakhouse USDC',
    address: '0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183',
    defillamaPoolId: '81ae8812-f04f-4f6e-9d71-ee5778f3a178',
  },
  {
    label: 'Steakhouse High Yield USDC v1.1',
    address: '0xBEEFA7B88064FeEF0cEe02AAeBBd95D30df3878F',
    defillamaPoolId: 'bf346d43-ef94-4277-b159-ebadb93caef1',
  },
];

export const USDC_DECIMALS = 6;
export const SECONDS_PER_YEAR = 31_536_000;
