import { neon } from '@neondatabase/serverless';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(dirname, '..', 'migrations');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL not set');
  process.exit(1);
}

const sql = neon(databaseUrl);

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

for (const file of files) {
  console.log(`\n== ${file} ==`);
  const content = readFileSync(path.join(migrationsDir, file), 'utf8');
  // Strip comment lines BEFORE splitting on ';' — a semicolon inside a `--`
  // comment (prose, not SQL) previously broke this by cutting a statement in
  // half mid-comment, sending literal fragment text like "NULL urls (not..."
  // to Postgres as if it were SQL. Comments-first avoids that whole class of
  // bug rather than special-casing it in the filter.
  const withoutComments = content
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statements = withoutComments
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    try {
      await sql(stmt);
      console.log('  OK:', stmt.split('\n')[0].slice(0, 70));
    } catch (e) {
      if (e.message?.includes('already exists')) {
        console.log('  SKIP (already exists):', stmt.split('\n')[0].slice(0, 70));
      } else {
        throw e;
      }
    }
  }
}

console.log('\nAll migrations applied.');
