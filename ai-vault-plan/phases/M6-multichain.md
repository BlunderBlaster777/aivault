# M6 — Multichain

**Duration:** 3 weeks build + 30 days live (own capital first)
**Depends on:** M5 exit criteria met and the beta has been boring for a while — do not start this early
**Blocks:** M7

**Goal:** Add Arbitrum as chain #2, with cross-chain rebalancing via intent-based bridging, bounded by on-chain limits from day one.

**Do not start this phase until M5 is stable.** Multichain adds real risk (bridge risk specifically) on top of a system that should already be working well single-chain. This is a deliberate "prove the boring version first" gate, not a formality.

---

## Repo scope for this phase

```
workers/data-collector/src/sources/
  aave.ts        # extend to accept chainId param
  morpho.ts       # extend to accept chainId param
workers/agent/src/
  gate1_candidates.ts   # extend: cross-chain comparison, bridge cost modeling
  gate4_execute.ts       # extend: Across integration
contracts/
  # Safe deployed at same CREATE2 address on Arbitrum — no new contract needed
  # StrategyExecutor: add Across SpokePool to allowedVenue, add bridge-specific limits
```

---

## Why this is harder than single-chain rebalancing

Your vault's funds live on one chain at a time. Moving them cross-chain means an actual bridge transaction — funds leave your audited contract, transit through third-party bridge infrastructure, and land elsewhere. Bridges are historically the single largest category of DeFi losses. This phase reintroduces exactly the kind of tail risk the rest of the architecture was designed to avoid, so treat every guardrail below as load-bearing, not optional.

---

## Data layer extension

- Extend `yield_snapshots` collection to Arbitrum (`chain_id` column already supports this from M1 — no schema change needed)
- Deploy the same collector logic against Arbitrum's Aave v3 and Morpho USDC markets

## Gate 1 extension — cross-chain candidates

```typescript
// Gate1Params gains: bridgeCostModel, bridgeLatencyEstimate
// Candidate.reasoning gains: bridgeCostUsd, bridgeLatencyMinutes (when from.chainId !== to.chainId)
//
// Cross-chain candidates must clear a HIGHER bar than same-chain ones —
// bridge cost + latency risk is added to the existing threshold, not
// treated as equivalent to an in-chain rebalance.
```

New eval category to add to the M2 suite: **`cross_chain_trap`** — a spread that looks attractive until bridge cost is accounted for. Zero false positives required here too, same as `trap` and `injection`.

## Bridging: Across Protocol

- Add Across's SpokePool contract to `allowedVenue` in `StrategyExecutor.sol`
- **New, separate on-chain limits for bridge actions specifically:**
  - Max % of position bridgeable per epoch (lower than the same-chain per-day cap)
  - Timelock on bridge actions above a threshold amount — a human-catchable window before large cross-chain moves execute
  - These are *additional* caps on top of the existing `maxPerTx`/`maxPerDay`, not a replacement for them

## In-flight capital handling

Funds mid-bridge are a **state the agent must model**, not an error condition. Gate 1 needs to know "$X is currently in transit, do not count it as available for a new rebalance, do not double-spend against it." Add an `inFlight` tracking table or extend `positions` with a `status` column (`'settled' | 'bridging'`).

---

## Account layer

Safe's CREATE2 address is already deterministic across chains from M5 — deploy the same address on Arbitrum. No new user-facing account flow needed, just extend the deployment script to a second chain.

---

## Testing requirements

- [ ] Extend fork tests to Arbitrum mainnet fork
- [ ] **Deliberate failure test:** bridge a small amount, simulate a stall/delay, confirm the agent does not double-spend or panic-retry
- [ ] Bridge cost model validated against several real bridges before relying on it for decisions

---

## Exit criteria

- [ ] 30 days, own capital only, cross-chain rebalances executing correctly
- [ ] Bridge cost model accurate within 20% of realized cost
- [ ] Deliberate stall test passes — no double-spend, no panic, correct state recovery
- [ ] New `cross_chain_trap` eval category: zero false positives

## Kill / re-plan criteria

**If bridge costs consistently eat the cross-chain APY spread:** don't force it. Ship single-chain and say so honestly rather than shipping a "multichain" feature that never actually fires because it never clears its own cost threshold. A feature that's correctly gated to never trigger is not a bug — but if that's the outcome, update the product description to match reality.

**Next:** `M7-productize.md`
