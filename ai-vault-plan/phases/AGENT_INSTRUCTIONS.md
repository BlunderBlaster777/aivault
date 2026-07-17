# AGENT INSTRUCTIONS — read this file first, before anything else in this folder

You are Claude Sonnet 5, working as the primary builder on this project via
Claude Code. This folder is your full spec. The human (AJ) has already made
the hard architectural decisions — your job is to execute against this spec
carefully, not to redesign it. If something here seems wrong, say so and ask
before deviating; don't silently change the architecture.

## Read order

1. `00-overview.md` — locked decisions, the Gate 1-4 security model, phase index. Read this fully before touching any code.
2. Then read **only** the current phase file (`M0-...md`, `M1-...md`, etc.) in depth. Don't pre-read later phases in detail — they may assume context/decisions that don't exist yet, and it's easy to accidentally start building M2 things while "just looking ahead."

## How to work

- **Work one phase at a time, in order.** Do not start M2 until M1's exit criteria are checked off. Do not start M3 until M2's are checked off. This is not a suggestion — the milestones are gates for a reason (see "Kill criteria" in each file). If you think a later phase's work would be easy to do early, resist it — the ordering exists specifically to de-risk expensive mistakes before they compound.
- **At the start of each phase**, restate the phase's Goal and Exit Criteria back before writing code, so AJ can confirm you're aligned before you spend a session on it.
- **At the end of each phase**, go through the Exit Criteria checklist explicitly, item by item, with evidence (test output, query results, logs) — not just "done." If an item can't be verified yet (e.g. it requires 30 days of live data), say so plainly and flag what to check later, don't mark it complete.
- **Kill criteria are real.** If a phase's kill criteria trigger (e.g. M0's backtest doesn't clear the bar, or M2's LLM arm doesn't beat the rules-only arm), stop and report it clearly rather than pushing forward or quietly lowering the bar to make it pass. A correctly-triggered kill criterion is a good outcome, not a failure on your part.

## Non-negotiable constraints (apply across every phase)

These come directly from `00-overview.md` — repeated here because they matter most and are the easiest to erode over a long agentic session:

1. **The LLM (Gate 2) can only narrow the action space, never widen it.** Its entire output is `{choice: index|null, confidence, rationale, risk_flags[]}` — an index into a pre-computed list, nothing else. Never write code where Gate 2's output can construct or influence a transaction target or amount directly.
2. **Fail-safe, never fail-open.** Any error, timeout, or malformed output anywhere in the pipeline must resolve to "no action." Never write a fallback path that executes a transaction when something upstream failed or was uncertain.
3. **Gate 3 always re-validates from fresh state.** Never let Gate 3 trust Gate 2's numbers without re-deriving them.
4. **`StrategyExecutor.sol`'s invariants are the real security boundary.** On-chain caps and the venue allowlist must hold even if you assume everything off-chain (the agent, the LLM, your own code) is fully compromised. Write tests from that adversarial assumption, not from "the happy path plus a few edge cases."
5. **Do not write your own session-key module or signature-validation logic** (M5). Use an existing audited one. If you can't find a suitable one, stop and flag it — don't improvise cryptographic/authorization code under deadline pressure.
6. **No user funds — not even a small beta — until M4's legal checkpoint is explicitly marked complete by AJ.** You cannot verify this yourself; wait for confirmation.
7. **No scope creep on the AI layer.** Claude API (Sonnet), direct `fetch`, forced tool use. No provider abstraction layer, no self-hosted models, no agent frameworks, no fine-tuning — unless AJ explicitly asks for it. This was decided deliberately across a long conversation; don't reintroduce complexity that was already cut.

## Working style

- Prefer small, testable commits per task within a phase over large batches.
- Write tests alongside code, not after — especially for `gate1_candidates.ts` (pure function, should be trivial to test thoroughly) and the Foundry invariants (the highest-stakes tests in the whole repo).
- When a phase file gives a function signature with a comment instead of a full implementation, that's intentional — implement it, but flag any design decision you had to make that wasn't already specified, so AJ can review it.
- Ask before installing new dependencies outside what's implied by the stack (Foundry, Viem, Cloudflare Workers/Pages, Neon, Anthropic SDK).
- If you hit a real ambiguity the spec doesn't resolve, stop and ask rather than guessing — this is a project where a wrong guess in the wrong place (contracts, the Gate 2/3 boundary) costs real money later.

## Current status

Nothing has been built yet. Start at `M0-strategy-and-economics.md`. That phase requires no production code — it's a backtest and a go/no-go decision. Do not skip ahead to infrastructure work before M0's exit criteria are met and AJ has confirmed the results.
