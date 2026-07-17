# M7 — Productize

**Depends on:** M3 and M6 exit criteria genuinely passed — not "close enough," actually passed
**Duration:** open-ended, this is the start of the ongoing product, not a fixed sprint

**Goal:** Public presets, real fee collection, marketing. Only reachable if the earlier gates were respected rather than rushed.

---

## Preconditions — check these honestly before starting

- [ ] M3's 30-day (and follow-up 14-day at $5k) results genuinely beat baseline — not backtest numbers, realized numbers
- [ ] M5's beta ran clean for its full window with real external users
- [ ] M6's multichain either works within its own cost model, or was honestly descoped to single-chain
- [ ] M4's legal structure was confirmed for the actual fee model and jurisdiction you're launching in — re-check if anything changed since M4

If any of these are "mostly" rather than "yes," go back and finish the phase properly. This is the point where shortcuts taken earlier become visible to the public and to regulators, not just to you.

---

## Scope for this phase

- Public-facing preset vaults (start with the one strategy that's proven, don't launch multiple untested presets simultaneously)
- Real fee collection wired to the model locked in M0 and confirmed in M4
- Marketing site / public dashboard — the decision-history transparency feature from M5 is your differentiator, lead with it
- Ongoing eval suite maintenance — every prompt change, every model version bump, every new venue added still runs through the full eval suite before deploy. This does not stop being required just because the product is live.
- Incident response plan — who gets paged, what the pause procedure is, how withdrawal-always-available gets communicated to users if something goes wrong

---

## Ongoing operational discipline (carries forward indefinitely)

- Every code change to `workers/agent/src/` still requires the eval suite to pass in CI with zero trap/injection false positives
- Fail-safe behavior (API failure → no action) remains non-negotiable at any scale
- New venues or new presets go through their own mini version of M0 → M3 (economics check → data → dry-run decision logging → own-capital validation) before opening to users — don't skip the validation step just because the core system is proven
