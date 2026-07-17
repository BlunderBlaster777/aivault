import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';
import { writeFileSync } from 'node:fs';

const client = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL) });

// Must match workers/data-collector/src/sources/morpho.ts and aave.ts exactly —
// this is a one-off analysis, not the production path, so correctness depends
// on staying in sync with the real formulas by hand. Verified against those
// files at time of writing.
const SECONDS_PER_YEAR = 31_536_000;
function priceAppreciationToApy(pricePerShareNow, pricePerSharePrev, elapsedSeconds) {
  const periodReturn = pricePerShareNow / pricePerSharePrev - 1;
  return Math.pow(1 + periodReturn, SECONDS_PER_YEAR / elapsedSeconds) - 1;
}
function liquidityRateRayToApy(liquidityRateRay) {
  const RAY = 10n ** 27n;
  const apr = Number(liquidityRateRay) / Number(RAY);
  return Math.pow(1 + apr / SECONDS_PER_YEAR, SECONDS_PER_YEAR) - 1;
}

const METAMORPHO_ABI = [
  { type: 'function', name: 'convertToAssets', stateMutability: 'view', inputs: [{ name: 'shares', type: 'uint256' }], outputs: [{ type: 'uint256' }] },
];
const AAVE_POOL_ABI = [
  {
    type: 'function', name: 'getReserveData', stateMutability: 'view',
    inputs: [{ name: 'asset', type: 'address' }],
    outputs: [{ type: 'tuple', components: [
      { name: 'configuration', type: 'uint256' }, { name: 'liquidityIndex', type: 'uint128' },
      { name: 'currentLiquidityRate', type: 'uint128' }, { name: 'variableBorrowIndex', type: 'uint128' },
      { name: 'currentVariableBorrowRate', type: 'uint128' }, { name: 'currentStableBorrowRate', type: 'uint128' },
      { name: 'lastUpdateTimestamp', type: 'uint40' }, { name: 'id', type: 'uint16' },
      { name: 'aTokenAddress', type: 'address' }, { name: 'stableDebtTokenAddress', type: 'address' },
      { name: 'variableDebtTokenAddress', type: 'address' }, { name: 'interestRateStrategyAddress', type: 'address' },
      { name: 'accruedToTreasury', type: 'uint128' }, { name: 'unbacked', type: 'uint128' },
      { name: 'isolationModeTotalDebt', type: 'uint128' },
    ] }],
  },
];

const AAVE_POOL = '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const MORPHO_VAULTS = [
  { label: 'Gauntlet USDC Prime', address: '0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61' },
  { label: 'Steakhouse Prime USDC', address: '0xBEEFE94c8aD530842bfE7d8B397938fFc1cb83b2' },
  { label: 'Steakhouse USDC', address: '0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183' },
  { label: 'Steakhouse High Yield USDC v1.1', address: '0xBEEFA7B88064FeEF0cEe02AAeBBd95D30df3878F' },
];

const DAYS = 30;
const currentBlock = await client.getBlockNumber();
const blocksPerDay = BigInt(Math.round((24 * 60 * 60) / 2)); // Base ~2s blocks

// Build a list of daily block numbers, oldest first, plus one extra day back
// so day 0's Morpho return can be computed against a real prior reading.
const dayBlocks = [];
for (let d = DAYS; d >= 0; d--) {
  dayBlocks.push({ day: d, block: currentBlock - blocksPerDay * BigInt(d) });
}

console.log(`Fetching ${dayBlocks.length} daily block timestamps...`);
const blockTimestamps = {};
for (const { block } of dayBlocks) {
  const b = await client.getBlock({ blockNumber: block });
  blockTimestamps[block.toString()] = Number(b.timestamp) * 1000;
  await new Promise((r) => setTimeout(r, 150));
}

console.log('Fetching Aave on-chain APY at each daily block...');
const aaveReadings = [];
for (const { day, block } of dayBlocks) {
  try {
    const reserveData = await client.readContract({ address: AAVE_POOL, abi: AAVE_POOL_ABI, functionName: 'getReserveData', args: [USDC], blockNumber: block });
    const apy = liquidityRateRayToApy(reserveData.currentLiquidityRate);
    aaveReadings.push({ day, timestampMs: blockTimestamps[block.toString()], apy });
  } catch (e) {
    console.log(`  Aave day ${day} FAILED: ${e.shortMessage || e.message}`);
  }
  await new Promise((r) => setTimeout(r, 150));
}

console.log('Fetching Morpho on-chain price-per-share at each daily block, computing realized 24h APY...');
const morphoReadings = {};
for (const vault of MORPHO_VAULTS) {
  morphoReadings[vault.address] = { label: vault.label, points: [] };
  let prev = null;
  for (const { day, block } of dayBlocks) {
    try {
      const raw = await client.readContract({ address: vault.address, abi: METAMORPHO_ABI, functionName: 'convertToAssets', args: [10n ** 18n], blockNumber: block });
      const pricePerShare = Number(raw) / 1e6;
      const timestampMs = blockTimestamps[block.toString()];
      if (prev) {
        const elapsedSeconds = (timestampMs - prev.timestampMs) / 1000;
        const apy = priceAppreciationToApy(pricePerShare, prev.pricePerShare, elapsedSeconds);
        morphoReadings[vault.address].points.push({ day, timestampMs, apy });
      }
      prev = { pricePerShare, timestampMs };
    } catch (e) {
      console.log(`  ${vault.label} day ${day} FAILED: ${e.shortMessage || e.message}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}

const out = { aave: aaveReadings, morpho: morphoReadings };
writeFileSync('historical-onchain.json', JSON.stringify(out, null, 2));
console.log('\nWrote historical-onchain.json');
