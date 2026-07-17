import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const rows = await sql(
  `SELECT market_id, price_per_share, observed_at FROM morpho_vault_state ORDER BY observed_at DESC LIMIT 10`
);
console.log(`${rows.length} row(s) in morpho_vault_state:`);
for (const r of rows) {
  console.log(`  ${r.observed_at} ${r.market_id.slice(0, 12)}... pricePerShare=${r.price_per_share}`);
}
