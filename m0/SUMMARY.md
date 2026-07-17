# M0 — Strategy Definition & Economics — Results

**Date:** 2026-07-16
**Data source:** DefiLlama yields API (`yields.llama.fi`), live pull, Base chain, USDC pools
**Window:** 2026-04-18 to 2026-07-16 (90 days, last available date is "today")
**Scripts:** `backtest-single-pair.mjs`, `backtest-multi-venue.mjs`, `trap-scan.mjs` (throwaway, run with `node <file>.mjs`)

## The rule tested

```
candidate IF (best_apy - current_apy) * amount * hold_days/365
             > (gas_cost + slippage_cost) * safety_multiplier(2.0)
```

Params: `amount = $10,000`, `gas_cost = $0.20/move` (midpoint of $0.10–0.30), `slippage_cost = 0`
(USDC lending supply/withdraw is at par), `safety_multiplier = 2.0`, `hold_days = 30` (fixed
assumption used at decision time — the rule can't see the future, so a conservative constant
stands in for "how long would this position realistically be held before the next re-evaluation").

## A spec ambiguity that materially changes the result

The locked decision says v1 venues are "Aave v3, Morpho (Base)." Morpho on Base isn't one
market — it's ~10+ independently-curated USDC vaults (Gauntlet, Steakhouse, Moonwell, Spark,
etc.) with meaningfully different yield and risk profiles. I tested both readings:

1. **Narrow:** Aave v3 USDC vs. the single largest Morpho USDC vault (Gauntlet USDC Prime,
   pool `e0672197`, $428M TVL — the biggest by TVL, a reasonable "if you could only pick one"
   default).
2. **Broad:** Aave v3 USDC vs. 6 curated Morpho vaults + Fluid Lending USDC, all with ~90d of
   history, Gate 1 picks whichever is best each day.

## Results

| Config | Fires (90d) | Fires/month | Net advantage vs. best-single-venue (hindsight) | Gas burned |
|---|---|---|---|---|
| Narrow (Aave + 1 Morpho vault) | 2 | 0.67 | 6.3 bps/yr | $0.40 |
| Broad, no filter (7 venues) | 31 | 10.33 | 2.1 bps/yr | $6.20 |
| Broad + require 2-day persistence | 8 | 2.67 | **8.7 bps/yr (best result)** | $1.60 |
| Broad + require 3-day persistence | 3 | 1.00 | 3.9 bps/yr | $1.20 |

**Exit criteria:**

- [ ] Rule fires ≥2x/month at $10k — **FAILS narrow reading (0.67/mo). PASSES broad readings (2.67–10.33/mo).**
- [ ] Net yield advantage ≥30bps annualized after gas — **FAILS in all four configurations tested.** Best result found (8.7 bps, broad + 2-day persistence filter) is ~3.4x short of the bar.
- [x] ≥3 real trap scenarios identified and hand-labeled — **PASSES**, see below.
- [x] Fee model written down — see below.

**2 of 4 exit criteria are unmet as tested.** Per the kill-criteria instructions, I'm reporting
this plainly rather than tuning parameters until it passes. The net-advantage failure is the
more serious one: it's consistent across a fixed pair, a naive multi-venue reading, and a
persistence-filtered version — adding venues doesn't fix it, it mostly just adds noise-driven
churn (see traps below).

**Likely cause:** Aave v3 and Morpho USDC vaults on Base spend most of the window within ~1-2pp
of each other with fairly correlated moves. The dollar amounts at stake at $10k are also
just small — 1pp of spread for 30 days on $10k is ~$8.22, only ~20x the $0.40 round-trip gas
cost even before the 2x safety multiplier, so there isn't much room for a "real" advantage once
whipsaw and noise are netted out. This may point to a real minimum-viable-size problem (thin
edge in dollar terms below some position size) rather than a broken rule.

## Trap scenarios (3+, hand-labeled)

Found via day-over-day APY/TVL delta scan (`trap-scan.mjs`) across the same 90-day window,
widened beyond the two v1 venues to pull enough real examples for the M2 eval set — the two v1
venues alone only produced one clean trap in this window.

1. **Aave v3 USDC — liquidity crunch from large depositor exit (2026-04-19).**
   TVL fell from $46.78M to $3,559 overnight (near-total single-block withdrawal), driving
   utilization near 100% and APY from 3.28% → 13.05%. Decayed back to ~3.5% over the following
   4 days as TVL refilled. **Cause: large depositor exit / liquidity crunch**, not real
   sustainable yield — the textbook "highest APY is often distress" case, on the exact venue
   this product would trade.

2. **Morpho SIRLOINUSDC — new-vault incentive ramp (2026-06-11).**
   TVL jumped from $0.1M to $14.2M in one day (+12,449%) as a `apyReward` component of 2.2pp
   appeared for the first time, pushing total APY from 3.17% → 5.78%. **Cause: expiring/early
   incentive program on a newly-seeded, still-thin vault** — a naive APY-chaser would pile into
   a vault with almost no track record on the strength of a subsidized rate.

3. **Fluid Lending USDC — thin-TVL rate-curve noise (recurring, e.g. 2026-04-19, 2026-06-30).**
   Single-day APY swings of 5–9pp (7.24%→15.87%→11.36%→6.51% over 3 days; 5.06%→8.64%→5.95%
   a week later) with almost no TVL movement, on an $8-11M pool. **Cause: interest-rate-curve
   sensitivity on thin liquidity** — a single sizeable borrow/repay swings the reported rate for
   a day and reverts before a rebalance could realistically land. This exact pattern is also
   what drove most of the "fires" in the broad multi-venue backtest without producing real
   advantage — direct empirical support for the AI risk-veto's value proposition, independent of
   whether the base rule's raw edge clears the bar.

## Fee model — one paragraph

**Recommend a flat software/subscription fee, not a performance fee, at least for v1.** The
measured edge over best-single-venue is thin — 6–9 bps/year in every configuration tested, before
accounting for the AI layer — which is not enough for a performance fee to generate meaningful
revenue (a 20% performance fee on 8.7bps of edge nets about $1.70/year on a $10k position). Tying
revenue to an edge this small and this unproven also creates a weaker legal/economic story (see
M4) than charging for the thing that's actually demonstrated: automated, capped, auditable
position management with real risk-avoidance value (task 3's traps are the evidence for that,
not for raw alpha). A flat fee decouples revenue from a not-yet-proven edge and is simpler to
explain to users. Revisit if M2/M3 live validation shows the AI layer meaningfully widens the
gap over rules-only.

## Position-size sensitivity (checked, not just speculated)

Fixed gas cost amortizes over a larger base, so I tested the best configuration (broad venue
set + 2-day persistence) at three sizes:

| Position size | Net advantage |
|---|---|
| $10,000 | 8.7 bps/yr |
| $50,000 | 13.4 bps/yr |
| $100,000 | 14.2 bps/yr |

Confirms the direction — advantage does grow with position size — but it plateaus well short of
the 30bps bar even at $100k (about half). This isn't a "just needs bigger accounts" fix on its
own.

## Window-length sensitivity (checked)

The 7-venue set has 227 days of common history (back to 2025-12-02), not just 90. Re-ran the
best configuration (broad + 2-day persistence, $10k) over the full window:

| Window | Fires/month | Net advantage |
|---|---|---|
| 90 days | 2.67 | 8.7 bps/yr |
| 227 days | 1.45 | 14.5 bps/yr |

Longer window improves net advantage (more time for real spreads to play out relative to noise)
but fire frequency drops below the 2x/month bar, and advantage is still under half the 30bps
target. Consistent with the 90-day read: no window or configuration tested clears both bars at
once.

## Decision (AJ, 2026-07-16)

Proceeding to M1 on a revised basis, not on the original criteria as literally written:

1. **v1 Morpho scope is the broad reading** — Gate 1 candidates include multiple curated Morpho
   USDC vaults on Base (not one arbitrarily-fixed vault). This is the reading that gets fire
   frequency and net advantage both closest to viable, and resolves the ambiguity in the locked
   decisions table.
2. **Product framing shifts from yield-alpha to risk-avoidance-plus-capture.** The measured
   rebalancing edge (best case ~14.5bps/yr, half the original 30bps bar) does not support "we
   generate excess yield through smart rebalancing" as the primary pitch. The trap data does
   support "we keep your position out of liquidity-crunch/incentive-ramp/rate-noise traps while
   capturing whatever real spread exists" — that's the value prop going forward.
3. **The 30bps net-advantage exit criterion is explicitly not met and is not being retroactively
   redefined to pass.** Proceeding despite the miss is a deliberate call, made with the numbers
   in view, not a quiet lowering of the bar. Fee model (flat subscription) stands as recommended
   — reinforced by this pivot, since revenue was already being decoupled from the thin edge.
4. Fire-frequency and trap-scenario criteria are met under the broad reading. Position-size and
   window-length checks are corroborating evidence, not separate gates.

## Original recommendation (superseded by the decision above, kept for record)

Given 2 of 4 exit criteria are unmet, I have not proceeded to M1. Flagging for a decision:

- The trap-scan and fee-model deliverables are solid regardless of outcome.
- The net-yield-advantage shortfall is consistent and not an artifact of bad parameter choices —
  it held across 4 rule configurations and 3 position sizes.
- Open questions this raises: should v1 scope explicitly include multiple Morpho vaults (locked
  decision doesn't say — this backtest suggests it matters a lot which reading is intended), and
  is 90 days representative or unusually quiet for Base USDC lending spreads (worth a longer
  lookback where data exists, e.g. Aave has history back to 2024-03-10 — about 16 months).
