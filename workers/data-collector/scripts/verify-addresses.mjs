import { createPublicClient, http, getAddress } from 'viem';
import { base } from 'viem/chains';

const client = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });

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
];

const ERC20_ABI = [
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'totalSupply', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
];

const AAVE_V3_POOL_BASE = getAddress('0xA238Dd80C259a72e81d7e4664a9801593F98d1c5');
const USDC_BASE = getAddress('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913');

console.log('Checking USDC contract at', USDC_BASE);
try {
  const [symbol, decimals] = await Promise.all([
    client.readContract({ address: USDC_BASE, abi: ERC20_ABI, functionName: 'symbol' }),
    client.readContract({ address: USDC_BASE, abi: ERC20_ABI, functionName: 'decimals' }),
  ]);
  console.log('  symbol:', symbol, ' decimals:', decimals);
} catch (e) {
  console.log('  FAILED:', e.shortMessage || e.message);
}

console.log('\nChecking Aave v3 Pool at', AAVE_V3_POOL_BASE, '- getReserveData(USDC)');
try {
  const reserveData = await client.readContract({
    address: AAVE_V3_POOL_BASE,
    abi: AAVE_POOL_ABI,
    functionName: 'getReserveData',
    args: [USDC_BASE],
  });
  console.log('  aTokenAddress:', reserveData.aTokenAddress);
  console.log('  currentLiquidityRate (ray):', reserveData.currentLiquidityRate.toString());
  const apr = Number(reserveData.currentLiquidityRate) / 1e27;
  console.log('  implied APR: ', (apr * 100).toFixed(3), '%');

  const aTokenSymbol = await client.readContract({
    address: reserveData.aTokenAddress,
    abi: ERC20_ABI,
    functionName: 'symbol',
  });
  console.log('  aToken symbol:', aTokenSymbol);
} catch (e) {
  console.log('  FAILED:', e.shortMessage || e.message);
}
