import { neon } from '@neondatabase/serverless';
const evalDb = neon(process.env.NEON_EVAL_DATABASE_URL);

for (let i = 1; i <= 5; i++) {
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
  console.log(`Run ${i}: ${result.length} rows in ${Date.now() - start}ms`);
}
