import { createPublicClient, http } from 'viem';
import { base } from 'viem/chains';
import type { Chain, PublicClient, Transport } from 'viem';
import {
  getDb,
  insertYieldSnapshots,
  insertMarketSignals,
  insertCollectorError,
  getMorphoVaultStateBefore,
  insertMorphoVaultState,
} from '@aidefimanager/db';
import {
  AAVE_V3_POOL_BASE,
  USDC_BASE,
  MORPHO_USDC_VAULTS_BASE,
  CHAIN_ID_BASE,
} from '@aidefimanager/shared';
import type { YieldSnapshot } from '@aidefimanager/shared';
import { fetchAaveSnapshot } from './sources/aave.js';
import { fetchMorphoSnapshot } from './sources/morpho.js';
import { fetchDefillamaSnapshots } from './sources/defillama.js';
import { fetchSignals } from './sources/signals.js';
import { findDivergences } from './normalize.js';

export interface Env {
  DATABASE_URL: string;
  BASE_RPC_URL: string;
  CHAIN_ID: string;
  AAVE_GOVERNANCE_RSS_URL?: string;
}

// Maps our on-chain marketId to DefiLlama's pool UUID for the cross-check source.
const DEFILLAMA_POOL_MAP = [
  {
    chainId: CHAIN_ID_BASE,
    venue: 'aave-v3' as const,
    marketId: AAVE_V3_POOL_BASE,
    defillamaPoolId: '7e0661bf-8cf3-45e6-9424-31916d4c7b84',
  },
  ...MORPHO_USDC_VAULTS_BASE.map((vault) => ({
    chainId: CHAIN_ID_BASE,
    venue: 'morpho' as const,
    marketId: vault.address,
    defillamaPoolId: vault.defillamaPoolId,
  })),
];

// 24h, matching DefiLlama's own methodology for Morpho pools exactly: their
// yield-server adapter calls Morpho's API with avgNetApy(lookback: ONE_DAY) —
// a trailing 24h average, not an instantaneous rate (confirmed by reading
// DefiLlama/yield-server's morpho-blue adapter source). A shorter on-chain
// lookback was tried first (60 min) and worked for avoiding tick-to-tick
// quantization noise, but produced 25-54bps divergence against DefiLlama in
// live data — a real methodology mismatch (1h realized return vs. 24h
// average), not noise. 24h fixes both: it's strictly less exposed to USDC
// rounding noise than 60min was, and it measures the same quantity DefiLlama
// does. Tradeoff: first real reading per vault now takes 24h instead of 1h.
const MORPHO_APY_LOOKBACK_MINUTES = 24 * 60;

async function fetchAllMorphoSnapshots<
  transport extends Transport = Transport,
  chain extends Chain | undefined = Chain | undefined,
>(client: PublicClient<transport, chain>, sql: ReturnType<typeof getDb>): Promise<YieldSnapshot[]> {
  const snapshots: YieldSnapshot[] = [];
  for (const vault of MORPHO_USDC_VAULTS_BASE) {
    const previous = await getMorphoVaultStateBefore(sql, {
      chainId: CHAIN_ID_BASE,
      marketId: vault.address,
      minAgeMinutes: MORPHO_APY_LOOKBACK_MINUTES,
    });
    const result = await fetchMorphoSnapshot(client, vault.address, CHAIN_ID_BASE, previous);
    // Always logged every tick (append-only) so future lookbacks have data to diff against.
    await insertMorphoVaultState(sql, {
      chainId: CHAIN_ID_BASE,
      marketId: vault.address,
      pricePerShare: result.pricePerShare,
      observedAt: new Date(),
    });
    if (result.snapshot) snapshots.push(result.snapshot);
  }
  return snapshots;
}

// Dead-letter logging per M1's orchestration spec ("log any rejected promise
// to a dead-letter table / alert"). Always console.error too — the DB write
// can itself fail (it did, silently, for ~14h during initial deploy — see
// DEPLOY.md), so a live-tail-visible fallback matters independently of the table.
async function logError(sql: ReturnType<typeof getDb>, source: string, reason: unknown): Promise<void> {
  const message = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : undefined;
  console.error(`${source} fetch failed`, reason);
  await insertCollectorError(sql, { source, message, stack });
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const sql = getDb(env);

    // CHAIN_ID is set in wrangler.toml but every address/constant this worker
    // reads (AAVE_V3_POOL_BASE, MORPHO_USDC_VAULTS_BASE, ...) is hardcoded to
    // Base regardless — so validate the configured var matches what the code
    // actually targets rather than silently ignoring it. A real mismatch here
    // (e.g. a future multichain misconfiguration) would otherwise tag Base
    // reads with the wrong chainId in yield_snapshots, a real correctness bug.
    const configuredChainId = Number(env.CHAIN_ID);
    if (configuredChainId !== CHAIN_ID_BASE) {
      await logError(
        sql,
        'config',
        new Error(`CHAIN_ID mismatch: wrangler.toml has "${env.CHAIN_ID}", code targets ${CHAIN_ID_BASE}`)
      );
      return; // fail-safe: no action
    }

    const client = createPublicClient({ chain: base, transport: http(env.BASE_RPC_URL) });

    const [aaveResult, morphoResult, defillamaResult, signalsResult] = await Promise.allSettled([
      fetchAaveSnapshot(client, AAVE_V3_POOL_BASE, USDC_BASE, CHAIN_ID_BASE),
      fetchAllMorphoSnapshots(client, sql),
      fetchDefillamaSnapshots(DEFILLAMA_POOL_MAP),
      fetchSignals(env),
    ]);

    const onchainSnapshots: YieldSnapshot[] = [];
    if (aaveResult.status === 'fulfilled') onchainSnapshots.push(aaveResult.value);
    else await logError(sql, 'aave', aaveResult.reason);

    if (morphoResult.status === 'fulfilled') onchainSnapshots.push(...morphoResult.value);
    else await logError(sql, 'morpho', morphoResult.reason);

    let defillamaSnapshots: YieldSnapshot[] = [];
    if (defillamaResult.status === 'fulfilled') defillamaSnapshots = defillamaResult.value;
    else await logError(sql, 'defillama', defillamaResult.reason);

    if (onchainSnapshots.length > 0) await insertYieldSnapshots(sql, onchainSnapshots);
    if (defillamaSnapshots.length > 0) await insertYieldSnapshots(sql, defillamaSnapshots);

    for (const divergence of findDivergences(onchainSnapshots, defillamaSnapshots)) {
      console.warn('APY divergence flagged', divergence);
    }

    if (signalsResult.status === 'fulfilled') {
      if (signalsResult.value.length > 0) await insertMarketSignals(sql, signalsResult.value);
    } else {
      await logError(sql, 'signals', signalsResult.reason);
    }
  },
};
