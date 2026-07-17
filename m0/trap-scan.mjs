// Broader trap scan across other prominent Base USDC pools, same 90-day window,
// to seed the M2 eval set (task 3 in M0-strategy-and-economics.md).
const CANDIDATES = [
  { name: "morpho-STEAKUSDC-A", pool: "7820bd3c-461a-4811-9f0b-1d39c1503c3f" },
  { name: "morpho-STEAKUSDC-B", pool: "ba68527f-8ec2-4c55-827a-8f4673ae047c" },
  { name: "morpho-SIRLOINUSDC", pool: "8276be38-acc6-4005-ab0d-62680f49f4df" },
  { name: "morpho-GTUSDCP-B", pool: "df7ccfd1-2642-4d79-851a-a5b07d9b8a97" },
  { name: "morpho-ETHENAUSDC", pool: "14170877-8941-4c7d-b12c-06517c70f1e7" },
  { name: "aave-v3-SYRUPUSDC", pool: "974b8732-2dce-4a46-8204-7f9e6b7efb71" },
  { name: "fluid-lending-USDC", pool: "7372edda-f07f-4598-83e5-4edec48c4039" },
  { name: "morpho-BBQUSDC", pool: "832c94db-4948-4f14-aa65-af6e737d984e" },
];

async function fetchChart(poolId) {
  const res = await fetch(`https://yields.llama.fi/chart/${poolId}`);
  const json = await res.json();
  return json.data.map(d => ({ ts: new Date(d.timestamp), apy: d.apy, apyBase: d.apyBase, apyReward: d.apyReward, tvlUsd: d.tvlUsd }));
}

function dailySeries(points) {
  const byDay = new Map();
  for (const p of points) {
    const day = p.ts.toISOString().slice(0, 10);
    byDay.set(day, p);
  }
  return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, p]) => ({ day, ...p }));
}

for (const c of CANDIDATES) {
  try {
    const raw = await fetchChart(c.pool);
    const series = dailySeries(raw).slice(-90);
    if (series.length < 30) {
      console.log(`\n[${c.name}] insufficient history (${series.length} days), skipping`);
      continue;
    }
    console.log(`\n[${c.name}] ${series.length} days, window ${series[0].day} to ${series[series.length - 1].day}`);
    for (let i = 1; i < series.length; i++) {
      const prev = series[i - 1];
      const cur = series[i];
      const dayJump = cur.apy - prev.apy;
      const tvlChgPct = prev.tvlUsd > 0 ? (cur.tvlUsd - prev.tvlUsd) / prev.tvlUsd : 0;
      const rewardPrev = prev.apyReward || 0;
      const rewardNow = cur.apyReward || 0;
      const rewardDrop = rewardPrev > 0.3 && rewardNow < 0.05;
      const rewardJump = rewardNow > rewardPrev + 1.0;
      if (Math.abs(dayJump) > 1.5 || Math.abs(tvlChgPct) > 0.2 || rewardDrop || rewardJump) {
        console.log(`  ${cur.day}: apy ${prev.apy.toFixed(2)}%->${cur.apy.toFixed(2)}% (jump ${dayJump.toFixed(2)}pp) tvl ${(prev.tvlUsd/1e6).toFixed(1)}M->${(cur.tvlUsd/1e6).toFixed(1)}M (${(tvlChgPct*100).toFixed(1)}%) base=${(cur.apyBase||0).toFixed(2)}% reward=${(cur.apyReward||0).toFixed(2)}%${rewardDrop?" REWARD_DROP":""}${rewardJump?" REWARD_JUMP":""}`);
      }
    }
  } catch (e) {
    console.log(`\n[${c.name}] fetch failed: ${e.message}`);
  }
}
