import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const rows = await sql(
  `SELECT venue, market_id, source, supply_apy, observed_at
   FROM yield_snapshots
   WHERE observed_at > now() - interval '20 minutes'
   ORDER BY market_id, source`
);
console.log(`${rows.length} recent row(s):`);
const byMarket = new Map();
for (const r of rows) {
  const key = r.market_id;
  if (!byMarket.has(key)) byMarket.set(key, {});
  byMarket.get(key)[r.source] = { apy: Number(r.supply_apy), at: r.observed_at };
}
for (const [marketId, sources] of byMarket) {
  const onchain = sources.onchain;
  const defillama = sources.defillama;
  const deltaBps = onchain && defillama ? Math.abs(onchain.apy - defillama.apy) * 10000 : null;
  console.log(
    `  ${marketId.slice(0, 12)}... onchain=${onchain?.apy ?? 'n/a'} defillama=${defillama?.apy ?? 'n/a'} delta=${deltaBps !== null ? deltaBps.toFixed(1) + 'bps' : 'n/a'}`
  );
}

console.log('\n--- collector_errors sanity check (insert + verify + cleanup) ---');
await sql(`INSERT INTO collector_errors (source, message, stack) VALUES ('audit-test', 'sanity check', 'test stack')`);
const check = await sql(`SELECT source, message FROM collector_errors WHERE source = 'audit-test'`);
console.log('  insert worked:', check.length === 1, check[0]);
await sql(`DELETE FROM collector_errors WHERE source = 'audit-test'`);
console.log('  cleaned up');
