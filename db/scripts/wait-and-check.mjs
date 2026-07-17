import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

console.log('Waiting up to 7 minutes for the first cron tick to land data...');
const deadline = Date.now() + 7 * 60 * 1000;

while (Date.now() < deadline) {
  const rows = await sql(
    `SELECT venue, market_id, asset, supply_apy, source, observed_at
     FROM yield_snapshots
     ORDER BY observed_at DESC
     LIMIT 10`
  );
  if (rows.length > 0) {
    console.log(`\nFound ${rows.length} row(s):`);
    for (const r of rows) {
      console.log(`  ${r.observed_at} [${r.source}] ${r.venue} ${r.market_id.slice(0, 10)}... apy=${r.supply_apy}`);
    }
    process.exit(0);
  }
  console.log(`  (no rows yet, ${Math.round((deadline - Date.now()) / 1000)}s left) ${new Date().toISOString()}`);
  await new Promise((r) => setTimeout(r, 20000));
}

console.log('\nTimed out waiting for data. Check wrangler tail / Cloudflare dashboard logs for errors.');
process.exit(1);
