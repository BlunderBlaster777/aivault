// Sensitivity check: does fire frequency / yield advantage change materially if
// Gate 1's candidate set includes multiple curated Morpho USDC vaults on Base
// (not just one fixed vault) alongside Aave v3? Only venues with ~90d of history used.

const VENUES = [
  { name: "aave", pool: "7e0661bf-8cf3-45e6-9424-31916d4c7b84" },
  { name: "morpho-GTUSDCP", pool: "e0672197-9f3e-4414-bca5-e6b4c90aa469" },
  { name: "morpho-STEAKUSDC-A", pool: "7820bd3c-461a-4811-9f0b-1d39c1503c3f" },
  { name: "morpho-STEAKUSDC-B", pool: "ba68527f-8ec2-4c55-827a-8f4673ae047c" },
  { name: "morpho-GTUSDCP-B", pool: "df7ccfd1-2642-4d79-851a-a5b07d9b8a97" },
  { name: "morpho-BBQUSDC", pool: "832c94db-4948-4f14-aa65-af6e737d984e" },
  { name: "fluid-lending", pool: "7372edda-f07f-4598-83e5-4edec48c4039" },
];

const AMOUNT = Number(process.env.AMOUNT || 10000);
const GAS_COST_PER_MOVE = 0.20;
const SAFETY_MULTIPLIER = 2.0;
const HOLD_DAYS_ASSUMED = 30;

async function fetchChart(poolId) {
  const res = await fetch(`https://yields.llama.fi/chart/${poolId}`);
  const json = await res.json();
  return json.data.map(d => ({ ts: new Date(d.timestamp), apy: d.apy, tvlUsd: d.tvlUsd }));
}
function dailySeries(points) {
  const byDay = new Map();
  for (const p of points) byDay.set(p.ts.toISOString().slice(0, 10), p);
  return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, p]) => ({ day, ...p }));
}

const data = {};
for (const v of VENUES) {
  const raw = await fetchChart(v.pool);
  data[v.name] = new Map(dailySeries(raw).map(p => [p.day, p]));
}

// common days across ALL venues
let commonDays = null;
for (const v of VENUES) {
  const days = new Set(data[v.name].keys());
  commonDays = commonDays === null ? days : new Set([...commonDays].filter(d => days.has(d)));
}
const sortedDays = [...commonDays].sort();
const WINDOW_DAYS = Number(process.env.WINDOW_DAYS || 90);
const last90 = sortedDays.slice(-WINDOW_DAYS);
console.log(`Common days across all ${VENUES.length} venues: ${sortedDays.length}, using last ${last90.length}`);
console.log(`Window: ${last90[0]} to ${last90[last90.length - 1]}`);

function apyOf(venue, day) { return data[venue].get(day).apy; }
function tvlOf(venue, day) { return data[venue].get(day).tvlUsd; }

// start in whichever venue has highest apy on day 0
let current = VENUES.map(v => v.name).reduce((best, name) =>
  apyOf(name, last90[0]) > apyOf(best, last90[0]) ? name : best, VENUES[0].name);

const REQUIRE_PERSISTENCE_DAYS = Number(process.argv[2] || 1); // 1 = no persistence filter (original), 2+ = require the gap to hold N consecutive days
const moves = [];
for (let i = 1; i < last90.length; i++) {
  const day = last90[i];
  const currentApy = apyOf(current, day);
  let bestAlt = current, bestAltApy = currentApy;
  for (const v of VENUES) {
    if (v.name === current) continue;
    const a = apyOf(v.name, day);
    if (a > bestAltApy) { bestAlt = v.name; bestAltApy = a; }
  }
  if (bestAlt === current) continue;
  const gain = (bestAltApy - currentApy) / 100 * AMOUNT * (HOLD_DAYS_ASSUMED / 365);
  const cost = GAS_COST_PER_MOVE * SAFETY_MULTIPLIER;
  if (gain <= cost) continue;

  if (REQUIRE_PERSISTENCE_DAYS > 1) {
    let persists = true;
    for (let k = 1; k < REQUIRE_PERSISTENCE_DAYS; k++) {
      const j = i - k;
      if (j < 0) { persists = false; break; }
      const dayJ = last90[j];
      if (apyOf(bestAlt, dayJ) <= apyOf(current, dayJ)) { persists = false; break; }
    }
    if (!persists) continue;
  }

  moves.push({ day, from: current, to: bestAlt, fromApy: currentApy, toApy: bestAltApy, gap: bestAltApy - currentApy });
  current = bestAlt;
}

console.log(`\nTotal fires: ${moves.length} (${(moves.length / last90.length * 30).toFixed(2)}/month)`);
moves.forEach(m => console.log(`  ${m.day}: ${m.from} (${m.fromApy.toFixed(2)}%) -> ${m.to} (${m.toApy.toFixed(2)}%), gap=${m.gap.toFixed(2)}pp`));

// yield capture
function simulateStrategy() {
  let venue = VENUES.map(v => v.name).reduce((best, name) =>
    apyOf(name, last90[0]) > apyOf(best, last90[0]) ? name : best, VENUES[0].name);
  let value = AMOUNT;
  let moveIdx = 0;
  for (let i = 0; i < last90.length; i++) {
    const day = last90[i];
    if (moveIdx < moves.length && moves[moveIdx].day === day) {
      value -= GAS_COST_PER_MOVE;
      venue = moves[moveIdx].to;
      moveIdx++;
    }
    value *= (1 + apyOf(venue, day) / 100 / 365);
  }
  return value;
}
function simulateHold(venueName) {
  let value = AMOUNT;
  for (const day of last90) value *= (1 + apyOf(venueName, day) / 100 / 365);
  return value;
}

const strategyEnd = simulateStrategy();
const holds = VENUES.map(v => ({ name: v.name, end: simulateHold(v.name) }));
const bestHold = holds.reduce((a, b) => (a.end > b.end ? a : b));

const windowDays = last90.length;
const strategyAnnualized = (strategyEnd / AMOUNT - 1) * (365 / windowDays);
const bestHoldAnnualized = (bestHold.end / AMOUNT - 1) * (365 / windowDays);
console.log(`\nStrategy end: $${strategyEnd.toFixed(2)} (${(strategyAnnualized * 100).toFixed(2)}% annualized)`);
console.log(`Best single-venue hold (hindsight): ${bestHold.name}, $${bestHold.end.toFixed(2)} (${(bestHoldAnnualized * 100).toFixed(2)}% annualized)`);
console.log(`Advantage: ${((strategyAnnualized - bestHoldAnnualized) * 10000).toFixed(1)} bps annualized`);
console.log(`Gas burned: $${(moves.length * GAS_COST_PER_MOVE).toFixed(2)}`);
