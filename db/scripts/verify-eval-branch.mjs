import { neon } from '@neondatabase/serverless';

const prod = neon(process.env.DATABASE_URL);
const evalDb = neon(process.env.NEON_EVAL_DATABASE_URL);

console.log('=== Prod ===');
const prodCounts = await prod(`
  SELECT
    (SELECT count(*) FROM yield_snapshots) AS yield_snapshots,
    (SELECT count(*) FROM market_signals) AS market_signals,
    (SELECT count(*) FROM morpho_vault_state) AS morpho_vault_state,
    (SELECT count(*) FROM collector_errors) AS collector_errors
`);
console.log(prodCounts[0]);

console.log('\n=== Eval branch ===');
const evalCounts = await evalDb(`
  SELECT
    (SELECT count(*) FROM yield_snapshots) AS yield_snapshots,
    (SELECT count(*) FROM market_signals) AS market_signals,
    (SELECT count(*) FROM morpho_vault_state) AS morpho_vault_state,
    (SELECT count(*) FROM collector_errors) AS collector_errors
`);
console.log(evalCounts[0]);

console.log('\n=== Independence check: insert a test row into eval only, confirm prod unaffected ===');
await evalDb(`
  INSERT INTO collector_errors (source, message) VALUES ('eval-branch-test', 'testing branch independence')
`);
const evalAfter = await evalDb(`SELECT count(*) AS n FROM collector_errors WHERE source = 'eval-branch-test'`);
const prodAfter = await prod(`SELECT count(*) AS n FROM collector_errors WHERE source = 'eval-branch-test'`);
console.log('eval branch sees the test row:', evalAfter[0].n === '1');
console.log('prod does NOT see the test row (branch isolation confirmed):', prodAfter[0].n === '0');

await evalDb(`DELETE FROM collector_errors WHERE source = 'eval-branch-test'`);
console.log('cleaned up');
