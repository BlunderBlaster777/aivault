import { createPublicClient, http, getAddress } from 'viem';
import { base } from 'viem/chains';

const client = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') });

const METAMORPHO_ABI = [
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'asset', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  { type: 'function', name: 'totalAssets', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  {
    type: 'function',
    name: 'convertToAssets',
    stateMutability: 'view',
    inputs: [{ name: 'shares', type: 'uint256' }],
    outputs: [{ type: 'uint256' }],
  },
];

const USDC_BASE = getAddress('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913');

// From Morpho's public GraphQL API (blue-api.morpho.org), Base chain, USDC vaults, sorted by TVL.
const CANDIDATES = [
  { label: 'Gauntlet USDC Prime', address: '0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61' },
  { label: 'Steakhouse Prime USDC', address: '0xBEEFE94c8aD530842bfE7d8B397938fFc1cb83b2' },
  { label: 'Steakhouse USDC', address: '0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183' },
  { label: 'Steakhouse High Yield USDC v1.1', address: '0xBEEFA7B88064FeEF0cEe02AAeBBd95D30df3878F' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const c of CANDIDATES) {
  const address = getAddress(c.address);
  console.log(`\n${c.label} — ${address}`);
  try {
    const symbol = await client.readContract({ address, abi: METAMORPHO_ABI, functionName: 'symbol' });
    await sleep(2500);
    const decimals = await client.readContract({ address, abi: METAMORPHO_ABI, functionName: 'decimals' });
    await sleep(2500);
    const assetAddr = await client.readContract({ address, abi: METAMORPHO_ABI, functionName: 'asset' });
    await sleep(2500);
    const totalAssets = await client.readContract({ address, abi: METAMORPHO_ABI, functionName: 'totalAssets' });
    await sleep(2500);
    const assetMatchesUsdc = getAddress(assetAddr) === USDC_BASE;
    const pricePerShare = await client.readContract({
      address,
      abi: METAMORPHO_ABI,
      functionName: 'convertToAssets',
      args: [10n ** BigInt(decimals)],
    });
    console.log(`  symbol=${symbol} decimals=${decimals} asset=${assetAddr} (USDC match: ${assetMatchesUsdc})`);
    console.log(`  totalAssets=${(Number(totalAssets) / 1e6).toLocaleString()} USDC, pricePerShare=${Number(pricePerShare) / 1e6}`);
  } catch (e) {
    console.log('  FAILED:', e.shortMessage || e.message);
    console.log('  cause:', e.cause?.message ?? e.cause ?? '(none)');
    console.log('  details:', e.details ?? '(none)');
  }
  await sleep(3000);
}
