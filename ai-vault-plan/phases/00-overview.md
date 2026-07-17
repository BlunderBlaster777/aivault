# AI-Managed Yield Vault — Overview & Locked Decisions

Read this first. Then work phase files in order: `M0` → `M1` → `M2` → `M3` → `M4` → `M5` → `M6` → `M7`.

Each phase file is self-contained: goal, tasks, deliverables, exit criteria, kill criteria.
Do not start a phase until the previous phase's exit criteria are checked off.

**Product in one line:** Multichain yield aggregation + AI-assisted decision engine + constrained on-chain executor. Users deposit into a smart account they own; an agent rebalances within on-chain-enforced limits and explains every move.

---

## Locked decisions (do not relitigate mid-build)

| Decision | Choice | Rationale |
|---|---|---|
| Database | Neon Postgres (serverless driver over HTTP, pooled connection) | Real SQL, window functions for backtesting, branching for replay |
| Custody | Safe smart account + audited session-key module | Agent never holds unrestricted authority |
| Addressing | CREATE2 deterministic, same address all chains | Multichain UX, no per-chain key management |
| Bridging | Across Protocol, allowlisted route only | Intent-based, real track record |
| Vault accounting | ERC-4626 shares | Standard, well-audited patterns |
| Fee model | **DECIDE IN M0** — flat software fee vs. performance fee | Changes legal posture; lock before user funds |
| v1 asset scope | USDC only | No cross-asset pricing complexity |
| v1 venues | Aave v3, Morpho (Base) | Both known already; lending-only = no IL to model |
| Chain order | Base (v1) → Arbitrum (M6) → others later | Prove single-chain before adding bridge risk |
| AI role | Risk veto + ranker over pre-computed candidates | LLM narrows, never widens |
| AI model | Claude API, Sonnet 4.6, direct `fetch`. No provider abstraction, no self-hosted models, no agent frameworks. | Simplest thing that can be deleted if evals say cut it |
| Stack | Foundry · TypeScript + Viem · Cloudflare Workers + Pages · Neon Postgres | Matches existing tooling |

**Explicitly out of scope until stated otherwise:** LP/IL exposure, leverage, non-stable assets, multichain execution, public launch, self-hosted/open-weight models, agent frameworks (Hermes etc.), fine-tuning.

---

## The core security principle — read this before writing any agent code

```
GATE 1 (rules, trusted)    → computes candidates, does ALL arithmetic
GATE 2 (Claude, UNTRUSTED) → picks an index from Gate 1's list, or null
GATE 3 (rules, trusted)    → re-validates the pick from scratch
GATE 4 (on-chain, immutable) → allowlist + caps hold even if 1–3 are compromised
```

**The LLM can narrow the action space. It can never widen it.** Its entire output surface is an integer index, a confidence score, and a rationale string. It cannot emit an address or an amount. This is what makes it safe to feed it untrusted text (governance forums, announcements) at all.

**Fail-safe, never fail-open.** Any failure anywhere in the pipeline (API timeout, malformed output, out-of-range index, RPC error) results in **no action**. The position stays where it is, still earning. There is never a scenario where a failure causes a transaction.

---

## Phase index

| Phase | Goal | Duration | File |
|---|---|---|---|
| M0 | Prove the strategy is worth building | 3 days | `M0-strategy-and-economics.md` |
| M1 | Multichain-ready yield data pipeline | 1 week | `M1-data-layer.md` |
| M2 | Decision engine + AI, dry-run, 3 arms | 2 weeks | `M2-decision-engine.md` |
| M3 | Executor, own capital only | 2 weeks + 30d validation | `M3-executor-and-contracts.md` |
| M4 | Legal checkpoint | parallel with M3 | `M4-legal-checkpoint.md` |
| M5 | Session keys + private beta | 2 weeks + 30d | `M5-session-keys-and-beta.md` |
| M6 | Multichain | 3 weeks + 30d | `M6-multichain.md` |
| M7 | Productize | — | `M7-productize.md` |

**Critical path:**
```
M0 (3d) → M1 (1w) → M2 (2w) → M3 (2w + 30d) → M5 (2w + 30d) → M6 (3w + 30d)
                                     ↕
                                M4 (legal, parallel with M3)
```

**To first outside dollar:** ~4.5 months (~2 months is live validation you cannot compress)
**To multichain public product:** ~7.5 months

---

## Repo layout (reference — full detail lives in each phase file)

```
/
├── contracts/          # Foundry — M3
├── db/                 # Neon migrations + client — M1-M3, M5
├── packages/shared/    # types.ts, constants.ts — used by all workers
├── workers/
│   ├── data-collector/ # M1
│   ├── agent/          # M2, M3
│   └── api/             # M5
├── evals/               # M2
└── apps/dashboard/      # M5
```

---

## Master risk register

| Risk | Bites at | Mitigation |
|---|---|---|
| Strategy has no edge | M3 | 30d own-capital validation before anyone else's money |
| LLM hallucinates a move | M2/M3 | Output is an index only. Gate 3 re-validates. Gate 4 is immutable. |
| Prompt injection via signals | M2+ | LLM can't emit addresses; on-chain allowlist; untrusted-data tagging |
| LLM nondeterminism | M2+ | temp 0 + Gate 3 + full logging + eval suite on every change |
| Anthropic API outage | M3+ | Fail-safe: no action. Position keeps earning. Never fail open. |
| Agent key compromise | M3/M5 | Allowlist + caps make the key near-worthless to steal |
| Session-key module bug | M5 | Use audited module, never write your own |
| Bridge loss | M6 | Rate limits, timelock, single audited route, in-flight state modeling |
| Regulatory | M4 | Non-custodial structure + real legal read before user funds |
| Gas eats the spread | M0/M2 | Explicit cost model, 2x safety multiplier in the threshold |
