import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const rows = await sql(
  `SELECT venue, market_id, asset, supply_apy, source, observed_at
   FROM yield_snapshots
   ORDER BY observed_at DESC
   LIMIT 20`
);
console.log(`${rows.length} row(s):`);
for (const r of rows) {
  console.log(`  ${r.observed_at} [${r.source}] ${r.venue} ${r.market_id.slice(0, 12)}... apy=${r.supply_apy}`);
}

const signals = await sql(`SELECT title, published_at FROM market_signals ORDER BY published_at DESC LIMIT 5`);
console.log(`\n${signals.length} market_signal row(s):`);
for (const s of signals) console.log(`  ${s.published_at} ${s.title}`);
