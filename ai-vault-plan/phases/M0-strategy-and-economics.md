# M0 — Strategy Definition & Economics

**Duration:** 3 days
**Code required:** none (a throwaway backtest script is fine, doesn't need the real pipeline)
**Depends on:** nothing
**Blocks:** everything

**Goal:** Prove the strategy is worth building before writing a line of production code. This is the cheapest possible place to find out the idea doesn't work.

---

## Tasks

### 1. Write the v1 rule as one explicit expression

```
candidate IF (best_apy - current_apy) * amount * hold_days/365
             > (gas_cost + slippage_cost) * safety_multiplier(2.0)
```

If you can't write your strategy as a sentence, an LLM won't do it better — it'll just hide that you didn't have one.

### 2. Hand-backtest 90 days of Base USDC data

Pull historical Aave v3 + Morpho USDC supply APY on Base (DefiLlama's historical API is the fast path). Compute:

- How many times would the rule have fired?
- Total yield captured vs. buy-and-hold in the single best venue the whole period?
- Total gas burned, using $0.10–0.30/tx (your existing Base gas cost figures, L1-calldata-dominated)?

### 3. Find your traps

Scan the same 90 days for APY spikes. For each one, hand-label the cause: genuine demand, expiring incentive program, a large depositor exiting (liquidity crunch), a governance change, etc.

This has two jobs at once:
- Tells you whether the "highest APY is often distress" problem is real on Base specifically, or theoretical
- Becomes the seed of the eval set used in M2 — you need these labels before you can build the AI risk-veto layer

### 4. Lock the fee model

Write one paragraph describing what you sell: flat software/subscription fee, or a performance fee on yield generated. This decision changes your legal posture (see M4) — lock it now, don't revisit it later under pressure.

---

## Exit criteria — do not proceed if not met

- [ ] Rule fires ≥ 2x/month at $10k position size
- [ ] Net yield advantage over best-single-venue ≥ 30bps annualized after gas
- [ ] ≥ 3 real trap scenarios identified and hand-labeled
- [ ] Fee model written down in one paragraph

---

## Kill criteria

- **Fires < 2x/month at $10k** → no product at retail position sizes. Note the minimum viable size and decide honestly whether that's a business.
- **Zero real traps found in 90 days** → the AI risk-veto layer's core value proposition is unproven on Base. Seriously consider shipping M2 as rules-only and skipping the LLM entirely.

---

## Deliverable checklist

- [ ] Backtest script/notebook (throwaway is fine — Neon/production pipeline not required yet)
- [ ] Written summary: fire frequency, net yield advantage, gas burned
- [ ] 3+ labeled trap scenarios (informal notes are fine here; formal `eval_scenarios` JSON happens in M2)
- [ ] One-paragraph fee model decision

**Next:** `M1-data-layer.md`
