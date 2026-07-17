import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

console.log('=== collector_errors (any real errors since deploy?) ===');
const errors = await sql(`SELECT source, message, occurred_at FROM collector_errors ORDER BY occurred_at DESC LIMIT 20`);
console.log(`${errors.length} row(s)`);
for (const e of errors) console.log(`  ${e.occurred_at} [${e.source}] ${e.message}`);

console.log('\n=== yield_snapshots gap check (last 30 min, expect a tick every 5 min) ===');
const ticks = await sql(`
  SELECT date_trunc('minute', observed_at) AS minute, source, count(DISTINCT venue || market_id) AS markets
  FROM yield_snapshots
  WHERE observed_at > now() - interval '30 minutes'
  GROUP BY 1, 2
  ORDER BY 1 DESC
`);
for (const t of ticks) console.log(`  ${t.minute} [${t.source}] ${t.markets} markets`);

console.log('\n=== market_signals total + duplicate check ===');
const total = await sql(`SELECT count(*) AS n FROM market_signals`);
const dupes = await sql(`
  SELECT url, count(*) AS n FROM market_signals WHERE url IS NOT NULL GROUP BY url HAVING count(*) > 1
`);
console.log(`  total: ${total[0].n} rows, duplicate urls: ${dupes.length}`);

console.log('\n=== morpho_vault_state history depth (how close to 24h lookback satisfied?) ===');
const oldest = await sql(`
  SELECT market_id, min(observed_at) AS oldest, max(observed_at) AS newest, count(*) AS n
  FROM morpho_vault_state
  GROUP BY market_id
`);
for (const o of oldest) {
  const ageHours = (Date.now() - new Date(o.oldest).getTime()) / 3600000;
  console.log(`  ${o.market_id.slice(0, 12)}... oldest=${o.oldest} (${ageHours.toFixed(1)}h ago), n=${o.n}`);
}
