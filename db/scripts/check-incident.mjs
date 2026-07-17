import { neon } from '@neondatabase/serverless';
const sql = neon(process.env.DATABASE_URL);

const rows = await sql(`
  SELECT date_trunc('minute', observed_at) AS minute, source, count(*) AS n
  FROM yield_snapshots
  WHERE observed_at BETWEEN '2026-07-17 17:15:00+00' AND '2026-07-17 17:40:00+00'
  GROUP BY 1, 2
  ORDER BY 1
`);
for (const r of rows) console.log(`  ${r.minute} [${r.source}] ${r.n} rows`);
