import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';

const BASE_RPC_URL = process.env.BASE_RPC_URL;

console.log('BASE_RPC_URL set:', !!BASE_RPC_URL);

console.log('\n--- Testing Alchemy RPC (getBlockNumber) ---');
try {
  const client = createPublicClient({ chain: base, transport: http(BASE_RPC_URL) });
  const bn = await client.getBlockNumber();
  console.log('  OK, block number:', bn.toString());
} catch (e) {
  console.log('  FAILED:', e.message);
  console.log('  stack:', e.stack?.split('\n').slice(0, 5).join('\n'));
}

console.log('\n--- Testing getReserveData via Alchemy (same call the worker makes) ---');
try {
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
  const client = createPublicClient({ chain: base, transport: http(BASE_RPC_URL) });
  const reserveData = await client.readContract({
    address: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5',
    abi: AAVE_POOL_ABI,
    functionName: 'getReserveData',
    args: ['0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'],
  });
  console.log('  OK, aTokenAddress:', reserveData.aTokenAddress, 'liquidityRate:', reserveData.currentLiquidityRate.toString());
} catch (e) {
  console.log('  FAILED:', e.message);
  console.log('  cause:', e.cause?.message ?? '(none)');
}

