import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const AAVE_MARKET_ID = '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5';
const AAVE_DEFILLAMA_POOL = '7e0661bf-8cf3-45e6-9424-31916d4c7b84';
const MORPHO_DEFILLAMA_POOLS = {
  '0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61': 'e0672197-9f3e-4414-bca5-e6b4c90aa469',
  '0xBEEFE94c8aD530842bfE7d8B397938fFc1cb83b2': '7820bd3c-461a-4811-9f0b-1d39c1503c3f',
  '0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183': '81ae8812-f04f-4f6e-9d71-ee5778f3a178',
  '0xBEEFA7B88064FeEF0cEe02AAeBBd95D30df3878F': 'bf346d43-ef94-4277-b159-ebadb93caef1',
};

async function fetchDefillamaChart(poolId) {
  const res = await fetch(`https://yields.llama.fi/chart/${poolId}`);
  if (!res.ok) throw new Error(`chart fetch failed for ${poolId}: ${res.status}`);
  const json = await res.json();
  return json.data.map((d) => ({ ts: new Date(d.timestamp).getTime(), apy: d.apy }));
}

// Find the DefiLlama daily point closest to a given timestamp, within 12h.
function closestPoint(points, timestampMs, maxDeltaMs = 12 * 60 * 60 * 1000) {
  let best = null;
  let bestDelta = Infinity;
  for (const p of points) {
    const delta = Math.abs(p.ts - timestampMs);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = p;
    }
  }
  return bestDelta <= maxDeltaMs ? best : null;
}

const onchain = JSON.parse(readFileSync('../workers/data-collector/historical-onchain.json', 'utf8'));

const allComparisons = [];

console.log('=== Aave ===');
const aaveChart = await fetchDefillamaChart(AAVE_DEFILLAMA_POOL);
for (const reading of onchain.aave) {
  const match = closestPoint(aaveChart, reading.timestampMs);
  if (!match || match.apy === null) continue;
  const deltaBps = Math.abs(reading.apy - match.apy / 100) * 10000;
  allComparisons.push({ market: 'aave-v3', day: reading.day, onchain: reading.apy, defillama: match.apy / 100, deltaBps });
}

for (const [address, poolId] of Object.entries(MORPHO_DEFILLAMA_POOLS)) {
  const label = onchain.morpho[address]?.label ?? address;
  console.log(`=== ${label} ===`);
  const chart = await fetchDefillamaChart(poolId);
  for (const reading of onchain.morpho[address]?.points ?? []) {
    const match = closestPoint(chart, reading.timestampMs);
    if (!match || match.apy === null) continue;
    const deltaBps = Math.abs(reading.apy - match.apy / 100) * 10000;
    allComparisons.push({ market: label, day: reading.day, onchain: reading.apy, defillama: match.apy / 100, deltaBps });
  }
  await new Promise((r) => setTimeout(r, 300));
}

console.log('\n=== Full comparison table ===');
console.log('market,day,onchain_apy,defillama_apy,delta_bps,within_20bps');
for (const c of allComparisons) {
  console.log(`${c.market},${c.day},${(c.onchain * 100).toFixed(3)}%,${(c.defillama * 100).toFixed(3)}%,${c.deltaBps.toFixed(1)},${c.deltaBps <= 20}`);
}

const within20 = allComparisons.filter((c) => c.deltaBps <= 20).length;
const pct = (within20 / allComparisons.length) * 100;
console.log(`\n=== Summary ===`);
console.log(`Total comparisons: ${allComparisons.length}`);
console.log(`Within 20bps: ${within20} (${pct.toFixed(1)}%)`);
console.log(`Exit criterion (>=95%): ${pct >= 95 ? 'PASS' : 'FAIL'}`);

// Per-market breakdown
const byMarket = new Map();
for (const c of allComparisons) {
  if (!byMarket.has(c.market)) byMarket.set(c.market, []);
  byMarket.get(c.market).push(c);
}
console.log('\n=== Per-market breakdown ===');
for (const [market, comps] of byMarket) {
  const w = comps.filter((c) => c.deltaBps <= 20).length;
  const avgDelta = comps.reduce((s, c) => s + c.deltaBps, 0) / comps.length;
  console.log(`  ${market}: ${w}/${comps.length} within 20bps (${((w / comps.length) * 100).toFixed(1)}%), avg delta ${avgDelta.toFixed(1)}bps`);
}
