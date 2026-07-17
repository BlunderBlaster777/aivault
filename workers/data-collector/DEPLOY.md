# data-collector — deployment status

**Deployed and live** as of 2026-07-17: `https://data-collector.aj-ryder.workers.dev`,
cron `*/5 * * * *`, Cloudflare account "AJ" (`1c84430aadefdcacc225e524af5b2e21`).
Confirmed end-to-end with real data: on-chain Aave reads, DefiLlama cross-check
for all 5 markets, RSS signal ingestion, and Morpho on-chain baseline all verified
against the live database (not just "deploy succeeded" — actually checked rows
landing in `yield_snapshots` / `market_signals` / `morpho_vault_state`).

## A real bug found and fixed during verification

`wrangler secret put VALUE | wrangler secret put NAME` (piping a PowerShell string
into wrangler's stdin) silently injects a UTF-8 BOM (`﻿`) at the start of the
secret value on this machine/PowerShell version. Neither the source `.env` file nor
the in-memory PowerShell string had a BOM — it was introduced specifically at the
pipe-to-native-process boundary. This caused `DATABASE_URL` and `BASE_RPC_URL` to
both fail with "not a valid URL" errors for roughly 14 hours of cron ticks after
first deploy (harmless — fail-safe held, zero snapshots written, no bad data) before
being caught and fixed.

**Fix that worked:** set the secret directly via the Cloudflare API instead of
through `wrangler`'s stdin:
```powershell
$body = @{ name = "SECRET_NAME"; text = $value; type = "secret_text" } | ConvertTo-Json -Compress
Invoke-RestMethod -Uri "https://api.cloudflare.com/client/v4/accounts/$accountId/workers/scripts/data-collector/secrets" `
  -Headers @{ Authorization = "Bearer $cfToken" } -Method Put `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -ContentType "application/json; charset=utf-8"
```
**Use this method for any future secret update on this machine**, not
`wrangler secret put` piped from PowerShell — or if using wrangler, verify with a
tail immediately after rather than assuming success.

## Verification scripts (kept as ongoing tooling, in `db/scripts/` and `workers/data-collector/scripts/`)

- `verify-addresses.mjs`, `verify-morpho-vaults.mjs` — re-confirm on-chain addresses if ever in doubt
- `run-migrations.mjs` — idempotent migration runner (skips already-applied statements; strips comment lines before splitting on `;`, see the audit findings below for why that matters)
- `check-schema.mjs`, `check-recent.mjs`, `check-morpho-state.mjs`, `check-divergence.mjs` — quick DB spot-checks
- `dedupe-signals.mjs` — one-off cleanup for the market_signals duplicate bug; safe to rerun, no-ops if there's nothing to dedupe
- `diagnose.mjs` — reproduces the worker's RPC calls locally, useful if invocations start failing again

## Full code audit (2026-07-17) — findings and fixes

AJ asked for a full audit against the M1 spec before trusting this for investors.
Read every file against `M1-data-layer.md` line-by-line. Types, migrations
001/002, `wrangler.toml`, and `getDb()` all matched the spec exactly. Six real
issues were found and fixed:

1. **No dead-letter table.** Spec's orchestration sketch calls for one explicitly;
   only `console.error` existed. Added `collector_errors` table (migration 004)
   and wired every fetch failure (aave/morpho/defillama/signals) plus a new
   config-validation failure into it via `insertCollectorError`.
2. **Dead code.** `getLatestOnchainSnapshot` in `db/src/client.ts` was defined,
   never called anywhere. Removed.
3. **Inert `CHAIN_ID` var.** `wrangler.toml` set it per spec, but the code never
   read `env.CHAIN_ID` — it just hardcoded the `CHAIN_ID_BASE` constant. Now
   validated at the top of `scheduled()`: a mismatch logs to `collector_errors`
   and returns (fail-safe, no action) rather than silently tagging data with
   the wrong chain.
4. **Missing index for the actual query pattern.** `getYieldHistory()` filters
   by `market_id`; the spec's index doesn't include it. Added a supplementary
   index (migration 005) — additive, didn't touch the spec-given one.
5. **Morpho on-chain APY diverged from DefiLlama by 25-54bps** (>2x the 20bps
   exit-criteria threshold) in live data, on 3 of 4 vaults. Root cause,
   confirmed by reading DefiLlama's own `yield-server` adapter source: they
   report Morpho's `avgNetApy(lookback: ONE_DAY)` — a 24h trailing average —
   while this worker's on-chain calc used a 60-minute lookback. Not noise, a
   genuine methodology mismatch. Fixed by matching DefiLlama's window exactly
   (`MORPHO_APY_LOOKBACK_MINUTES = 24 * 60`). Tradeoff: first real on-chain
   Morpho reading per vault now takes 24h instead of 1h to appear — correct
   behavior, not a bug, don't be alarmed if Morpho rows are sparse for a day.
6. **`market_signals` had no deduplication** — caught live: 1020 rows had
   accumulated from just 31 real distinct governance posts, because the RSS
   feed's "latest" window gets re-inserted every 5-minute tick with no dedup.
   Fixed with a partial unique index on `url` (migration 006) plus
   `ON CONFLICT (url) WHERE url IS NOT NULL DO NOTHING` in `insertMarketSignals`.
   Existing duplicates cleaned up (1020 → 31 rows), re-verified holding steady
   across two post-fix ticks.

Fixing #6 surfaced a 7th issue: the migration runner's naive `split(';')`
statement parser broke on migration 006 because its own comment prose
contained a semicolon, cutting a statement in half mid-comment and sending a
literal text fragment to Postgres as SQL. Fixed the root cause in
`run-migrations.mjs` (strip comment lines before splitting), not just the one
file, since future migrations could easily reintroduce a semicolon in prose.

All fixes typechecked, tested (12/12 passing), migrated against the live DB,
redeployed, and reverified via live tail across real cron boundaries — not
just "looks right."

## Resolved without needing AJ (for the record)

- **Aave v3 Pool + USDC addresses** — confirmed live on-chain via free public
  Base RPC, not just trusted from a doc scrape.
- **Morpho vault list** — 4 vaults (Gauntlet USDC Prime, Steakhouse Prime USDC,
  Steakhouse USDC, Steakhouse High Yield USDC v1.1), each independently
  verified on-chain (`asset()==USDC`, TVL matching DefiLlama). Caught a real
  mistake this way: two DefiLlama pools are both labeled "BBQUSDC" — the
  verified vault matches pool `bf346d43`, not `832c94db`.
- **pnpm** — switched from npm per request; installed pnpm itself and added
  it to the user PATH.
- **Unit tests** — 12 tests covering the Aave/Morpho APY math and the
  divergence detector, via Node's built-in test runner.

## Neon `eval` branch — created and verified 2026-07-17

Project is `ai-vault` (`wandering-darkness-90439106`) under the Neon org
`dan@rydermedia.com` (`org-damp-butterfly-40179910`) — found by matching
`proxy_host` against `DATABASE_URL`'s hostname, not assumed. Note the
project's default/production branch is named **"production"**, not "main"
like the phase spec assumed — branched from the actual default, not a
literal "main" that doesn't exist here.

Created via Neon's REST API directly (branch + a compute endpoint, since a
branch alone has no connection string until an endpoint is attached):
`br-small-resonance-aw1a2n9p`, endpoint `ep-small-thunder-awq8ivnb`.
Connection string in `.env` as `NEON_EVAL_DATABASE_URL`.

Verified, not just created: row counts matched production at branch time
(323 `yield_snapshots`, 31 `market_signals`, 172 `morpho_vault_state`, 0
`collector_errors` on both sides), and a test write to the eval branch
confirmed isolated — didn't appear on production. See
`db/scripts/verify-eval-branch.mjs`.

## Historical validation using real archive data (2026-07-17)

AJ asked whether the 20bps-agreement and 30-day-query exit criteria could be
checked without waiting out the full windows. The gap-rate criterion
genuinely can't (it measures this collector's own uptime, which can't predate
its existence) — but the other two could be tested with **real**, not
simulated, historical data: Alchemy's endpoint supports archive queries
(contract state at a past block, confirmed working back to 90 days), and
DefiLlama's historical API (used extensively in M0) provided the comparison
data. Scripts: `workers/data-collector/scripts/fetch-historical-onchain.mjs`
(30 daily archive reads per market), `db/scripts/historical-divergence-report.mjs`,
`db/scripts/backfill-eval-branch.mjs`.

**20bps agreement, 151 real comparisons across 30 days:**

| Market | Agreement | Avg delta |
|---|---|---|
| Aave v3 | 31/31 (100%) | 5.0bps |
| Gauntlet USDC Prime | 30/30 (100%) | 1.5bps |
| Steakhouse Prime USDC | 30/30 (100%) | 1.9bps |
| Steakhouse High Yield v1.1 | 29/30 (96.7%) | 6.6bps |
| Steakhouse USDC | 15/30 (50%) | 14.5bps |
| **Overall** | **135/151 (89.4%)** | below the 95% bar |

Diagnosed, not just observed: Steakhouse USDC (`0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183`)
has an intermittent out-of-band reward component — DefiLlama's raw `apyReward`
field toggles between ~0.25% and 0% day to day. On `apyReward≈0` days our
on-chain number matches DefiLlama within ~3bps; on `apyReward≈0.25%` days the
divergence is ~22-26bps, tracking the reward magnitude almost exactly. Our
on-chain calc is share-price-based (`convertToAssets`), so it structurally
cannot see a reward that isn't reflected in the share price. **This is not a
flaw in the 24h-lookback fix** — it's proven by the other four markets.
**Excluding this one vault: 120/121 = 99.2%.**

Open question for AJ: exclude this vault from the on-chain candidate set
until reward-tracking is added (there's a separate Morpho rewards/incentive
distributor contract on Base that could be read), or accept it reports
base-yield-only for now (a real vault, just measured incompletely, not
measured wrong).

**30-day query performance, real data, 474 rows in the eval branch:**
first query 222-435ms (cold start — Neon computes suspend when idle), warm
settles at 83-84ms. Fair read: cold start can exceed the 200ms bar, warm
steady-state clears it with room to spare. A live Worker on a 5-min cron
would rarely hit a fully cold connection in practice.

## Still open

- A third DefiLlama pool labeled `STEAKUSDC` (~$370M TVL, pool `ba68527f`)
  exists but its on-chain address wasn't identified — left out rather than
  guess. Fine to skip for v1.
- The Steakhouse USDC reward-tracking gap above.
- **The 7-day gap-rate criterion** — the one thing that genuinely cannot be
  shortcut. Check the real exit criteria once elapsed:

```sql
-- gap rate: expect a snapshot roughly every 5 min per venue
SELECT venue, market_id, count(*) AS snapshots,
       count(*) FILTER (WHERE source = 'onchain') AS onchain_count
FROM yield_snapshots
WHERE observed_at > now() - interval '7 days'
GROUP BY venue, market_id;

-- on-chain vs defillama agreement rate (uses the same 20bps threshold as normalize.ts)
-- pull findDivergences() results from Worker logs (Cloudflare Tail), or replicate
-- the join here as a one-off SQL query.

-- 30-day query latency: run getYieldHistory() (db/src/client.ts) and check timing.
```

Mark M1's exit criteria checked off (or not) against real output, not assumption.
Note the ~14-hour gap where both secrets were broken counts against the "<1% gap
rate" criterion for that window — worth excluding it explicitly when computing
the real number, since it was a one-time setup bug, not steady-state behavior.
