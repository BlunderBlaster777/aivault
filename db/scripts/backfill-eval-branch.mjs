import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

// Backfills the EVAL branch (never production) with the real 30-day historical
// on-chain readings already fetched via archive queries, purely to load-test
// the "30-day query <200ms" exit criterion at realistic volume. Clearly
// synthetic-in-timing (backfilled after the fact) but NOT synthetic-in-value —
// every row is a real on-chain reading from a real historical block.
const evalDb = neon(process.env.NEON_EVAL_DATABASE_URL);

const AAVE_MARKET_ID = '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5';
const onchain = JSON.parse(readFileSync('../workers/data-collector/historical-onchain.json', 'utf8'));

let inserted = 0;

for (const reading of onchain.aave) {
  await evalDb`
    INSERT INTO yield_snapshots (chain_id, venue, market_id, asset, supply_apy, total_supplied, block_number, source, observed_at)
    VALUES (8453, 'aave-v3', ${AAVE_MARKET_ID}, 'USDC', ${reading.apy}, 0, 0, 'onchain', ${new Date(reading.timestampMs).toISOString()})
  `;
  inserted++;
}

for (const [address, data] of Object.entries(onchain.morpho)) {
  for (const point of data.points) {
    await evalDb`
      INSERT INTO yield_snapshots (chain_id, venue, market_id, asset, supply_apy, total_supplied, block_number, source, observed_at)
      VALUES (8453, 'morpho', ${address}, 'USDC', ${point.apy}, 0, 0, 'onchain', ${new Date(point.timestampMs).toISOString()})
    `;
    inserted++;
  }
}

console.log(`Inserted ${inserted} historical rows into eval branch`);

const total = await evalDb`SELECT count(*) AS n FROM yield_snapshots`;
console.log(`Eval branch yield_snapshots total: ${total[0].n}`);

// Now the actual exit-criteria query, timed, against realistic 30-day volume.
console.log('\n=== Timing getYieldHistory-equivalent query (30-day window) ===');
const start = Date.now();
const result = await evalDb`
  SELECT chain_id, venue, market_id, asset, supply_apy, total_supplied, total_borrowed, utilization, block_number, source, observed_at
  FROM yield_snapshots
  WHERE chain_id = 8453
    AND venue = 'morpho'
    AND market_id = '0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61'
    AND observed_at >= now() - interval '30 days'
  ORDER BY observed_at ASC
`;
const elapsed = Date.now() - start;
console.log(`Query returned ${result.length} rows in ${elapsed}ms`);
console.log(`Exit criterion (<200ms): ${elapsed < 200 ? 'PASS' : 'FAIL'}`);
