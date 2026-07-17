import type { Chain, PublicClient, Transport } from 'viem';
import { SECONDS_PER_YEAR } from '@aidefimanager/shared';
import type { YieldSnapshot, ChainId } from '@aidefimanager/shared';

const RAY = 10n ** 27n;

// Minimal ABI slice — only what getReserveData needs.
const AAVE_POOL_ABI = [
  {
    type: 'function',
    name: 'getReserveData',
    stateMutability: 'view',
    inputs: [{ name: 'asset', type: 'address' }],
    outputs: [
      {
        type: 'tuple',
        components: [
          { name: 'configuration', type: 'uint256' },
          { name: 'liquidityIndex', type: 'uint128' },
          { name: 'currentLiquidityRate', type: 'uint128' },
          { name: 'variableBorrowIndex', type: 'uint128' },
          { name: 'currentVariableBorrowRate', type: 'uint128' },
          { name: 'currentStableBorrowRate', type: 'uint128' },
          { name: 'lastUpdateTimestamp', type: 'uint40' },
          { name: 'id', type: 'uint16' },
          { name: 'aTokenAddress', type: 'address' },
          { name: 'stableDebtTokenAddress', type: 'address' },
          { name: 'variableDebtTokenAddress', type: 'address' },
          { name: 'interestRateStrategyAddress', type: 'address' },
          { name: 'accruedToTreasury', type: 'uint128' },
          { name: 'unbacked', type: 'uint128' },
          { name: 'isolationModeTotalDebt', type: 'uint128' },
        ],
      },
    ],
  },
] as const;

const ERC20_BALANCE_ABI = [
  {
    type: 'function',
    name: 'totalSupply',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/**
 * currentLiquidityRate is a ray (1e27) *linear* APR. Aave compounds per second,
 * so the standard conversion to APY is:
 *   apr = liquidityRate / RAY
 *   apy = (1 + apr / SECONDS_PER_YEAR) ^ SECONDS_PER_YEAR - 1
 * This matches Aave's own UI/subgraph convention (see Aave protocol-v2 docs,
 * "APY vs APR"), which is what we're cross-checking against DefiLlama for.
 */
export function liquidityRateRayToApy(liquidityRateRay: bigint): number {
  const apr = Number(liquidityRateRay) / Number(RAY);
  return Math.pow(1 + apr / SECONDS_PER_YEAR, SECONDS_PER_YEAR) - 1;
}

/** Reads Aave v3 Base USDC reserve data via getReserveData(). */
export async function fetchAaveSnapshot<
  transport extends Transport = Transport,
  chain extends Chain | undefined = Chain | undefined,
>(
  client: PublicClient<transport, chain>,
  poolAddress: `0x${string}`,
  usdcAddress: `0x${string}`,
  chainId: ChainId
): Promise<YieldSnapshot> {
  const [reserveData, blockNumber] = await Promise.all([
    client.readContract({
      address: poolAddress,
      abi: AAVE_POOL_ABI,
      functionName: 'getReserveData',
      args: [usdcAddress],
    }),
    client.getBlockNumber(),
  ]);

  const supplyApy = liquidityRateRayToApy(reserveData.currentLiquidityRate);

  const totalSupplied = await client.readContract({
    address: reserveData.aTokenAddress,
    abi: ERC20_BALANCE_ABI,
    functionName: 'totalSupply',
  });

  return {
    chainId,
    venue: 'aave-v3',
    marketId: poolAddress,
    asset: 'USDC',
    supplyApy,
    totalSupplied,
    totalBorrowed: null, // variable + stable debt token supply; add if M2 needs utilization from this source
    utilization: null,
    blockNumber,
    source: 'onchain',
    observedAt: new Date(),
  };
}
