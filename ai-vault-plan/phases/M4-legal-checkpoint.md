# M4 — Legal Checkpoint

**Duration:** runs in parallel with M3, must complete before M5 starts
**Depends on:** M3 in progress (ideally near its 30-day mark, so you have real results to discuss)
**Blocks:** M5

**Goal:** Confirm the non-custodial structure holds up before a single dollar of someone else's money enters the system. Not a coding phase — budget real money for this, and do it exactly here: after M3 has proven the strategy works, before M5 takes third-party funds.

---

## Why here specifically

- Too early (before M0/M3): you'd be paying for legal advice on a product that might not clear the economics bar at all.
- Too late (after M5 launches): any structural problem is now retrofitted around live user funds — the expensive way to fix it.

This is the cheapest point at which the advice is still useful.

---

## What to bring to the conversation

1. **The architecture, plainly stated:** users deposit into a smart contract / smart account they control; the AI agent has a scoped, on-chain-enforced permission (venue allowlist, per-tx cap, per-day cap) to rebalance within it; users can withdraw at any time without asking permission; the agent can never reach an arbitrary address.
2. **The fee model locked in M0** — flat software/subscription fee vs. performance fee. Bring both if undecided; this is exactly the kind of thing that changes the legal read.
3. **M3's actual 30-day results** — realized yield, whether it beat baseline, transaction history. Concrete performance data, not projections.
4. **The AI-decisioning disclosure question specifically** — ask directly whether autonomous LLM-assisted decisioning for retail users, in your jurisdiction, triggers any advisory-style obligations. This is an actively contested regulatory area; don't assume the non-custodial structure alone resolves it.

---

## Checklist

- [ ] Structure review: non-custodial smart account + scoped executor + always-available user withdrawal — confirm this holds up as described, not just in theory
- [ ] Fee model confirmed against adviser/manager/money-transmitter registration thresholds in your jurisdiction
- [ ] Posture on autonomous agent decisioning for retail — get a direct answer, not a general disclaimer
- [ ] Terms of Service drafted, including explicit disclosure that decisions are AI-assisted
- [ ] Risk disclosure drafted — smart contract risk, agent risk, market risk, spelled out plainly

---

## Exit criteria

- [ ] Written legal opinion or memo covering the four checklist items above
- [ ] Any required structural changes identified and scoped back into M5 before that phase starts
- [ ] ToS + risk disclosure ready for the M5 dashboard

## Kill / re-plan criteria

**If the structure as designed requires money-transmitter or investment-adviser licensing:** stop and re-plan. This changes the unit economics and possibly the entire business model — better to know now, with $5k of your own capital deployed, than after M5's beta users have funds in.

**Next:** `M5-session-keys-and-beta.md`
