# M5 — Session Keys + Private Beta

**Duration:** 2 weeks build + 30 days live
**Depends on:** M3 exit criteria met AND M4 legal checkpoint cleared
**Blocks:** M6

**Goal:** Other people's money, tightly bounded, small. This is the first phase where anyone besides you has funds at risk — every design choice here should reflect that.

---

## Repo scope for this phase

```
contracts/
  src/SessionKeyModule.sol   # DO NOT WRITE FROM SCRATCH — see below
workers/api/
  src/index.ts               # deposit/withdraw/position endpoints
  wrangler.toml
apps/dashboard/               # Cloudflare Pages
  src/
    ...
```

---

## Account layer

- **Safe smart accounts**, deployed via CREATE2 so each user's address is deterministic and identical across every future chain (this is what makes M6's multichain expansion painless later — same address on Arbitrum without new key management).
- **Session-key module: use an existing audited one.** Do not write your own signature-validation or permission-scoping logic for this. A bug here is a fund-draining bug. Evaluate the current state of Safe's module ecosystem (or ZeroDev/Biconomy's 4337 stack) at build time and pick the most battle-tested option available — check current audits before committing, this space moves fast.
- **Permission set granted to the agent's session key:**
  - Venue allowlist (same allowlist as the on-chain `StrategyExecutor` from M3 — keep these in sync)
  - Per-tx cap
  - Per-day cap
  - Expiry (force periodic re-grant, don't issue permanent keys)
  - User-revocable at any time, no confirmation delay

---

## Deposit / withdraw UI (`apps/dashboard`)

Minimum viable surface:
- Connect wallet → deploy (or detect existing) Safe account
- Deposit USDC
- Withdraw USDC — **must work with zero friction, this is the whole non-custodial claim being tested for real**
- **Decision-history view** — surface `llm_rationale` and `llm_risk_flags` from the `decisions` table per user. This is not a nice-to-have: "the agent skipped a 12% APY because it flagged `apy_unsustainable`" is your actual trust story, worth more to a skeptical user than the yield number itself.
- Session key status + a visible, working revoke button

---

## `workers/api/src/index.ts` — endpoint surface

```
POST /account/deploy          # trigger Safe CREATE2 deployment for a user
GET  /account/:address/position
GET  /account/:address/decisions   # paginated, joins decisions -> this user's positions
POST /session-key/grant
POST /session-key/revoke
```

Keep this API read-heavy. The only state-changing calls a user makes are deposit (direct to the Safe, not through your API), withdraw (direct), and session-key revoke (should also be directly callable on-chain by the user, not gated behind your backend being up).

---

## Beta parameters

- 5 known users (not public)
- $1,000 cap per user
- Daily monitoring — this is not a "set and forget" 30 days

---

## Exit criteria

- [ ] 30 days, 5 users, zero incidents
- [ ] Every user successfully self-withdraws at least once — this is the test that proves "non-custodial" is real and not just a claim in your docs
- [ ] At least one real user (not you, testing) revokes a session key successfully and the agent correctly loses the ability to act for that account
- [ ] Decision-history view confirmed legible to a non-technical user — have someone outside the build team read it and explain back what the agent did and why

## Kill / re-plan criteria

**Any incident involving user funds, however small:** stop, do not proceed to M6, do a full post-mortem before beta continues. This phase is where "small blast radius even if something goes wrong" gets tested against reality, not just Foundry invariants.

**Next:** `M6-multichain.md`
