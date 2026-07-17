import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

const before = await sql(`SELECT count(*) AS n FROM market_signals`);
console.log('Before:', before[0].n, 'rows');

// Keep the earliest-ingested row per url, delete the rest.
const result = await sql(`
  DELETE FROM market_signals a
  USING market_signals b
  WHERE a.url IS NOT NULL
    AND a.url = b.url
    AND a.ingested_at > b.ingested_at
`);

const after = await sql(`SELECT count(*) AS n FROM market_signals`);
console.log('After:', after[0].n, 'rows');
