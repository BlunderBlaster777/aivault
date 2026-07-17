// M0 throwaway backtest — Aave v3 vs Morpho (Gauntlet USDC Prime) USDC APY on Base, 90 days
// Rule: candidate IF (best_apy - current_apy) * amount * hold_days/365 > (gas_cost + slippage_cost) * safety_multiplier(2.0)

const AAVE_POOL = "7e0661bf-8cf3-45e6-9424-31916d4c7b84"; // aave-v3 USDC Base
const MORPHO_POOL = "e0672197-9f3e-4414-bca5-e6b4c90aa469"; // morpho-blue GTUSDCP (Gauntlet USDC Prime) Base

const AMOUNT = 10000; // $10k position
const HOLD_DAYS = 1; // rule re-evaluated daily; if it fires, cost is amortized over the days until next fire (computed below)
const GAS_COST_PER_MOVE = 0.20; // midpoint of $0.10-0.30/tx, one move = withdraw+deposit ~ approximate as 2 txns folded into this figure per spec's "gas_cost" term
const SLIPPAGE_COST = 0; // lending market deposits/withdraws at par, no slippage for USDC supply
const SAFETY_MULTIPLIER = 2.0;

async function fetchChart(poolId) {
  const res = await fetch(`https://yields.llama.fi/chart/${poolId}`);
  const json = await res.json();
  return json.data.map(d => ({ ts: new Date(d.timestamp), apy: d.apy, apyBase: d.apyBase, apyReward: d.apyReward, tvlUsd: d.tvlUsd }));
}

function dailySeries(points) {
  // collapse to one point per UTC day (last observation of the day)
  const byDay = new Map();
  for (const p of points) {
    const day = p.ts.toISOString().slice(0, 10);
    byDay.set(day, p);
  }
  return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, p]) => ({ day, ...p }));
}

const [aaveRaw, morphoRaw] = await Promise.all([fetchChart(AAVE_POOL), fetchChart(MORPHO_POOL)]);
const aave = dailySeries(aaveRaw);
const morpho = dailySeries(morphoRaw);

// align on common days, take last 90 days present in both
const aaveMap = new Map(aave.map(p => [p.day, p]));
const morphoMap = new Map(morpho.map(p => [p.day, p]));
const commonDays = [...aaveMap.keys()].filter(d => morphoMap.has(d)).sort();
const last90 = commonDays.slice(-90);

console.log(`Common days available: ${commonDays.length}, using last ${last90.length} days`);
console.log(`Window: ${last90[0]} to ${last90[last90.length - 1]}`);

const series = last90.map(day => ({
  day,
  aave: aaveMap.get(day).apy,
  morpho: morphoMap.get(day).apy,
  aaveBase: aaveMap.get(day).apyBase,
  aaveReward: aaveMap.get(day).apyReward,
  morphoBase: morphoMap.get(day).apyBase,
  morphoReward: morphoMap.get(day).apyReward,
  aaveTvl: aaveMap.get(day).tvlUsd,
  morphoTvl: morphoMap.get(day).tvlUsd,
}));

// --- Rule simulation ---
// Start position in whichever venue has the higher APY on day 0.
// Each subsequent day, check if switching to the other venue clears the threshold.
// Threshold uses the number of days since the last move (or since start) as hold_days,
// i.e. "would this move have been worth it given how long we'd have held afterward, evaluated day by day."
// We use a forward-looking, then-current simplification: at each day, compare current venue's APY
// vs the other venue's APY, assume the move would hold until the NEXT time the rule fires again
// (or end of window) — this is what "hold_days" means in the spec's expression, calculated after the fact.

let currentVenue = series[0].aave >= series[0].morpho ? "aave" : "morpho";
const moves = [];
let lastMoveDay = 0;

for (let i = 1; i < series.length; i++) {
  const row = series[i];
  const currentApy = currentVenue === "aave" ? row.aave : row.morpho;
  const otherVenue = currentVenue === "aave" ? "morpho" : "aave";
  const otherApy = currentVenue === "aave" ? row.morpho : row.aave;

  // hold_days: assume holding until end of window unless we can verify sooner; use remaining days as a conservative
  // proxy since we don't know the future move at decision time. We instead use a fixed evaluation horizon.
  const holdDaysAssumed = 30; // conservative fixed assumption used at decision time (can't see the future)
  const yieldGainAnnualized = (otherApy - currentApy) / 100 * AMOUNT * (holdDaysAssumed / 365);
  const cost = (GAS_COST_PER_MOVE + SLIPPAGE_COST) * SAFETY_MULTIPLIER;

  if (yieldGainAnnualized > cost) {
    moves.push({
      day: row.day,
      from: currentVenue,
      to: otherVenue,
      fromApy: currentApy,
      toApy: otherApy,
      apyGap: otherApy - currentApy,
      daysSinceLastMove: i - lastMoveDay,
      projectedGain: yieldGainAnnualized,
      cost,
    });
    currentVenue = otherVenue;
    lastMoveDay = i;
  }
}

console.log(`\n=== Rule fire count over ${series.length} days ===`);
console.log(`Total fires: ${moves.length}`);
console.log(`Fires per month (30d): ${(moves.length / series.length * 30).toFixed(2)}`);
moves.forEach(m => console.log(`  ${m.day}: ${m.from} (${m.fromApy.toFixed(2)}%) -> ${m.to} (${m.toApy.toFixed(2)}%), gap=${m.apyGap.toFixed(2)}pp, gain=$${m.projectedGain.toFixed(2)}, cost=$${m.cost.toFixed(2)}`));

// --- Yield capture comparison ---
// Strategy: earn currentVenue's APY each day, switching on move days (gas cost deducted at each move).
// Compare against buy-and-hold in whichever single venue had the higher AVERAGE apy over the window (best-single-venue, chosen with hindsight).
function simulateStrategyReturn() {
  let venue = series[0].aave >= series[0].morpho ? "aave" : "morpho";
  let value = AMOUNT;
  let moveIdx = 0;
  for (let i = 0; i < series.length; i++) {
    const row = series[i];
    if (moveIdx < moves.length && moves[moveIdx].day === row.day) {
      value -= GAS_COST_PER_MOVE; // pay gas on move day
      venue = moves[moveIdx].to;
      moveIdx++;
    }
    const apy = venue === "aave" ? row.aave : row.morpho;
    value *= (1 + apy / 100 / 365);
  }
  return value;
}

function simulateBuyAndHold(venue) {
  let value = AMOUNT;
  for (const row of series) {
    const apy = venue === "aave" ? row.aave : row.morpho;
    value *= (1 + apy / 100 / 365);
  }
  return value;
}

const strategyEnd = simulateStrategyReturn();
const aaveHoldEnd = simulateBuyAndHold("aave");
const morphoHoldEnd = simulateBuyAndHold("morpho");
const bestSingleVenueEnd = Math.max(aaveHoldEnd, morphoHoldEnd);
const bestSingleVenueName = aaveHoldEnd >= morphoHoldEnd ? "aave" : "morpho";

const windowDays = series.length;
const strategyReturn = (strategyEnd / AMOUNT - 1);
const bestSingleReturn = (bestSingleVenueEnd / AMOUNT - 1);
const strategyAnnualized = strategyReturn * (365 / windowDays);
const bestSingleAnnualized = bestSingleReturn * (365 / windowDays);
const advantageBps = (strategyAnnualized - bestSingleAnnualized) * 10000;

console.log(`\n=== Yield capture over ${windowDays} days, $${AMOUNT} position ===`);
console.log(`Strategy end value: $${strategyEnd.toFixed(2)} (${(strategyReturn * 100).toFixed(3)}% over window, ${(strategyAnnualized * 100).toFixed(2)}% annualized)`);
console.log(`Aave buy-and-hold end value: $${aaveHoldEnd.toFixed(2)} (${((aaveHoldEnd / AMOUNT - 1) * 100).toFixed(3)}% over window)`);
console.log(`Morpho buy-and-hold end value: $${morphoHoldEnd.toFixed(2)} (${((morphoHoldEnd / AMOUNT - 1) * 100).toFixed(3)}% over window)`);
console.log(`Best single venue (hindsight): ${bestSingleVenueName}, ${(bestSingleAnnualized * 100).toFixed(2)}% annualized`);
console.log(`Strategy advantage over best-single-venue: ${advantageBps.toFixed(1)} bps annualized`);
console.log(`Total gas burned: $${(moves.length * GAS_COST_PER_MOVE).toFixed(2)}`);

// --- Trap scan: flag APY spikes (>2x 7-day trailing median, or >5pp single-day jump) ---
console.log(`\n=== Spike scan (APY jumps) ===`);
function scanSpikes(name, key) {
  const spikes = [];
  for (let i = 1; i < series.length; i++) {
    const val = series[i][key];
    const dayOverDayJump = val - series[i - 1][key];
    const tvlKey = name === "aave" ? "aaveTvl" : "morphoTvl";
    const tvlPrev = series[i - 1][tvlKey];
    const tvlNow = series[i][tvlKey];
    const tvlChangePct = tvlPrev > 0 ? (tvlNow - tvlPrev) / tvlPrev : 0;
    let median = null;
    let medianFlag = false;
    if (i >= 7) {
      const window = series.slice(i - 7, i).map(r => r[key]).sort((a, b) => a - b);
      median = window[Math.floor(window.length / 2)];
      medianFlag = median > 0 && val > median * 1.5 && val - median > 1.0;
    }
    const rewardKey = name === "aave" ? "aaveReward" : "morphoReward";
    const rewardPrev = series[i - 1][rewardKey] || 0;
    const rewardNow = series[i][rewardKey] || 0;
    const rewardDropToZero = rewardPrev > 0.3 && rewardNow < 0.05;

    if (medianFlag || Math.abs(dayOverDayJump) > 1.5 || Math.abs(tvlChangePct) > 0.2 || rewardDropToZero) {
      spikes.push({ day: series[i].day, venue: name, apy: val, trailingMedian: median, dayOverDayJump, tvl: tvlNow, tvlChangePct, rewardPrev, rewardNow, rewardDropToZero });
    }
  }
  return spikes;
}
const aaveSpikes = scanSpikes("aave", "aave");
const morphoSpikes = scanSpikes("morpho", "morpho");
[...aaveSpikes, ...morphoSpikes].sort((a, b) => a.day.localeCompare(b.day)).forEach(s => {
  const medStr = s.trailingMedian !== null ? `${s.trailingMedian.toFixed(2)}%` : "n/a";
  const rewardStr = s.rewardDropToZero ? ` REWARD_DROP(${s.rewardPrev.toFixed(2)}%->${s.rewardNow.toFixed(2)}%)` : "";
  console.log(`  ${s.day} [${s.venue}] apy=${s.apy.toFixed(2)}% (7d median ${medStr}, day/day jump ${s.dayOverDayJump.toFixed(2)}pp, tvl chg ${(s.tvlChangePct * 100).toFixed(1)}%) tvl=$${(s.tvl / 1e6).toFixed(2)}M${rewardStr}`);
});

console.log(`\nTotal spike days flagged: aave=${aaveSpikes.length}, morpho=${morphoSpikes.length}`);

// Dump full series to a file for manual trap inspection
console.log(`\n=== Full series (for manual trap review) ===`);
console.log("day,aave_apy,aave_base,aave_reward,morpho_apy,morpho_base,morpho_reward,aave_tvl,morpho_tvl");
for (const row of series) {
  console.log(`${row.day},${row.aave.toFixed(4)},${(row.aaveBase ?? 0).toFixed(4)},${(row.aaveReward ?? 0).toFixed(4)},${row.morpho.toFixed(4)},${(row.morphoBase ?? 0).toFixed(4)},${(row.morphoReward ?? 0).toFixed(4)},${row.aaveTvl},${row.morphoTvl}`);
}
