# M3 — Executor, Own Capital Only

**Duration:** 2 weeks build + 30 days live validation (then 14 more days at higher capital)
**Depends on:** M2 exit criteria met
**Blocks:** M5 (M4 legal runs in parallel with this phase)

**Goal:** Real transactions, real yield, your money only. No third-party funds. No session-key module yet — that's M5. This phase's 30-day exit criterion is the real go/no-go for the entire product.

---

## Repo scope for this phase

```
contracts/
  src/
    StrategyExecutor.sol
    interfaces/
      IAaveV3Pool.sol
      IMorphoVault.sol
  test/
    StrategyExecutor.t.sol
    StrategyExecutor.invariants.t.sol
    fork/BaseForkExecute.t.sol
  script/Deploy.s.sol
  foundry.toml
db/migrations/004_positions.sql
workers/agent/src/gate4_execute.ts
```

---

## `StrategyExecutor.sol` — this contract IS the entire security model

Every invariant below must pass Foundry fuzz testing before any capital — even your own — touches this contract on mainnet.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title StrategyExecutor
/// @notice Holds vault assets, exposes a capped, allowlisted rebalance
///         function callable only by a designated agent address. Owner
///         retains unconditional withdrawal rights at all times, even
///         while paused.
contract StrategyExecutor is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public owner;
    address public agent;

    mapping(address => bool) public allowedVenue;

    uint256 public maxPerTx;
    uint256 public maxPerDay;
    uint256 public dailySpent;
    uint256 public dayStart;

    bool public paused;

    event Rebalanced(address indexed from, address indexed to, uint256 amount);
    event AgentUpdated(address indexed newAgent);
    event VenueUpdated(address indexed venue, bool allowed);
    event LimitsUpdated(uint256 maxPerTx, uint256 maxPerDay);
    event Paused();
    event Unpaused();
    event Withdrawn(address indexed token, uint256 amount, address indexed to);

    error NotOwner();
    error NotAgent();
    error IsPaused();
    error VenueNotAllowed(address venue);
    error ExceedsPerTxLimit();
    error ExceedsDailyLimit();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAgent() {
        if (msg.sender != agent) revert NotAgent();
        _;
    }

    modifier notPaused() {
        if (paused) revert IsPaused();
        _;
    }

    constructor(address _owner, address _agent, uint256 _maxPerTx, uint256 _maxPerDay) {
        owner = _owner;
        agent = _agent;
        maxPerTx = _maxPerTx;
        maxPerDay = _maxPerDay;
        dayStart = block.timestamp;
    }

    /// @notice Move `amount` of the vault's asset from `from` to `to`.
    /// @dev `from`/`to` MUST both be in allowedVenue. This function cannot
    ///      send funds to an arbitrary address — that is the entire point
    ///      of the allowlist, and it holds even if the off-chain agent
    ///      (including the LLM feeding it) is fully compromised.
    function rebalance(address from, address to, uint256 amount)
        external
        onlyAgent
        notPaused
        nonReentrant
    {
        if (!allowedVenue[from]) revert VenueNotAllowed(from);
        if (!allowedVenue[to]) revert VenueNotAllowed(to);
        if (amount > maxPerTx) revert ExceedsPerTxLimit();

        _rollDailyWindowIfNeeded();
        if (dailySpent + amount > maxPerDay) revert ExceedsDailyLimit();
        dailySpent += amount;

        _withdrawFromVenue(from, amount);
        _depositToVenue(to, amount);

        emit Rebalanced(from, to, amount);
    }

    function setAgent(address _agent) external onlyOwner {
        agent = _agent;
        emit AgentUpdated(_agent);
    }

    function setVenue(address venue, bool allowed) external onlyOwner {
        allowedVenue[venue] = allowed;
        emit VenueUpdated(venue, allowed);
    }

    function setLimits(uint256 _maxPerTx, uint256 _maxPerDay) external onlyOwner {
        maxPerTx = _maxPerTx;
        maxPerDay = _maxPerDay;
        emit LimitsUpdated(_maxPerTx, _maxPerDay);
    }

    function pause() external onlyOwner {
        paused = true;
        emit Paused();
    }

    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused();
    }

    /// @notice ALWAYS available to owner, regardless of paused state. The
    ///         non-negotiable escape hatch — withdrawal rights must never
    ///         depend on agent behavior or pause state.
    function withdraw(address token, uint256 amount) external onlyOwner nonReentrant {
        IERC20(token).safeTransfer(owner, amount);
        emit Withdrawn(token, amount, owner);
    }

    function _rollDailyWindowIfNeeded() internal {
        if (block.timestamp >= dayStart + 1 days) {
            dayStart = block.timestamp;
            dailySpent = 0;
        }
    }

    function _withdrawFromVenue(address venue, uint256 amount) internal {
        // venue-specific adapter call — implement per Aave/Morpho interface.
        // This is real Solidity work with its own fork tests; do not guess
        // at Aave vs. Morpho deposit/withdraw semantics inline here.
    }

    function _depositToVenue(address venue, uint256 amount) internal {
        // venue-specific adapter call
    }
}
```

---

## Required Foundry invariants (`StrategyExecutor.invariants.t.sol`)

These must all pass. Fuzz the agent-callable surface (`rebalance()` only) with a random walk of `(from, to, amount)` including out-of-allowlist addresses and over-limit amounts, and assert every invariant holds after each call:

- `invariant_agentCannotReachNonAllowlistedAddress()`
- `invariant_agentCannotExceedMaxPerTx()`
- `invariant_agentCannotExceedMaxPerDay()`
- `invariant_agentCannotCallWithdraw()`
- `invariant_agentCannotUnpause()`
- `invariant_ownerCanAlwaysWithdrawEvenWhenPaused()`
- `invariant_dailySpentResetsAfter24h()`

## Fork test (`fork/BaseForkExecute.t.sol`)

Fork Base mainnet at a recent block. Deploy `StrategyExecutor` pointed at **real** Aave v3 and Morpho USDC markets. Execute a real rebalance against live venue contracts. This is the test that catches interface mismatches unit tests can't — required before every mainnet deploy, not just the first one.

---

## `db/migrations/004_positions.sql`

```sql
CREATE TABLE positions (
  id          BIGSERIAL PRIMARY KEY,
  chain_id    INTEGER NOT NULL,
  venue       TEXT NOT NULL,
  market_id   TEXT NOT NULL,
  asset       TEXT NOT NULL,
  amount      NUMERIC(78,0) NOT NULL,
  entered_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at   TIMESTAMPTZ
);

-- only one open position per (chain,venue,asset) in v1 (single-position strategy)
CREATE UNIQUE INDEX idx_positions_open
  ON positions (chain_id, venue, asset) WHERE closed_at IS NULL;
```

---

## `workers/agent/src/gate4_execute.ts`

```typescript
/**
 * Simulates via eth_call, then submits if simulation matches expectation.
 * Writes ExecutionResult back to the decisions row. On any mismatch
 * between simulated and expected outcome: abort, alert, do NOT retry
 * automatically.
 */
export async function execute(
  action: FinalAction,
  candidate: Candidate,
  env: AgentEnv
): Promise<ExecutionResult>;
```

Wire this into `workers/agent/src/index.ts` from M2, gated by an env var:

```typescript
if (env.LIVE_ARM === 'rules_llm_sized' && gate3Result.approved) {
  await execute(gate3Result.finalAction, candidates[gate3Result.finalAction.candidateIndex!], env);
}
```

`LIVE_ARM` is unset through M2 (pure dry-run). Set it here, only after the M2 eval gate has passed.

---

## Operational requirements

- [ ] `eth_call` simulation before every submission (same pattern as your liquidation bot)
- [ ] TOTP-gated manual pause endpoint (reuse WBTC bot auth pattern)
- [ ] Alerting on: failed tx, simulation mismatch, cap hit, agent stale > 2 cron cycles, any Gate 2/3 anomaly

## Deployment sequence

1. Base Sepolia — agent live 3 days, watch for anything unexpected
2. Base mainnet — fund with $500
3. 30 days live, real capital, monitored daily
4. If 30-day results are good: scale to $5,000, run 14 more days

---

## Exit criteria — the real go/no-go for the whole product

- [ ] 30 days live on Base mainnet, real capital, **zero unexpected transactions**
- [ ] Realized net yield ≥ best-single-venue baseline (measured, not estimated)
- [ ] All Foundry invariant tests passing
- [ ] Fork test passing against current mainnet state
- [ ] Scaled to $5k, 14 more days, results hold

## Kill criteria

**If realized yield < baseline after the 30-day window: stop.** Do not proceed to M5. The strategy doesn't work at this size/venue set on real capital, regardless of what the backtest said. This is the cheapest point in the whole plan to learn that — go back to M0 with what you learned before touching anyone else's money.

**Next:** `M4-legal-checkpoint.md` (run in parallel with this phase) → `M5-session-keys-and-beta.md`
