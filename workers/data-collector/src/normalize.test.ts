import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDivergences } from './normalize.js';
import type { YieldSnapshot } from '@aidefimanager/shared';

function makeSnapshot(overrides: Partial<YieldSnapshot>): YieldSnapshot {
  return {
    chainId: 8453,
    venue: 'aave-v3',
    marketId: '0xpool',
    asset: 'USDC',
    supplyApy: 0.03,
    totalSupplied: 1000n,
    totalBorrowed: null,
    utilization: null,
    blockNumber: 1n,
    source: 'onchain',
    observedAt: new Date(),
    ...overrides,
  };
}

test('findDivergences: identical APYs produce no divergence', () => {
  const onchain = [makeSnapshot({ supplyApy: 0.03, source: 'onchain' })];
  const defillama = [makeSnapshot({ supplyApy: 0.03, source: 'defillama' })];
  assert.deepEqual(findDivergences(onchain, defillama), []);
});

test('findDivergences: 15bps gap is under the 20bps default threshold, not flagged', () => {
  const onchain = [makeSnapshot({ supplyApy: 0.03, source: 'onchain' })];
  const defillama = [makeSnapshot({ supplyApy: 0.0315, source: 'defillama' })];
  assert.deepEqual(findDivergences(onchain, defillama), []);
});

test('findDivergences: 25bps gap exceeds the 20bps default threshold, flagged', () => {
  const onchain = [makeSnapshot({ supplyApy: 0.03, source: 'onchain' })];
  const defillama = [makeSnapshot({ supplyApy: 0.0325, source: 'defillama' })];
  const result = findDivergences(onchain, defillama);
  assert.equal(result.length, 1);
  assert.ok(result[0].deltaBps > 20);
});

test('findDivergences: unmatched markets (no defillama row for this marketId) are skipped, not flagged', () => {
  const onchain = [makeSnapshot({ marketId: '0xonly-onchain', supplyApy: 0.5 })];
  const defillama = [makeSnapshot({ marketId: '0xother', supplyApy: 0.01 })];
  assert.deepEqual(findDivergences(onchain, defillama), []);
});

test('findDivergences: matches on chainId+venue+marketId, not on array position', () => {
  const onchain = [
    makeSnapshot({ marketId: '0xA', venue: 'aave-v3', supplyApy: 0.03 }),
    makeSnapshot({ marketId: '0xB', venue: 'morpho', supplyApy: 0.9 }),
  ];
  const defillama = [
    makeSnapshot({ marketId: '0xB', venue: 'morpho', supplyApy: 0.9, source: 'defillama' }),
    makeSnapshot({ marketId: '0xA', venue: 'aave-v3', supplyApy: 0.0325, source: 'defillama' }),
  ];
  const result = findDivergences(onchain, defillama);
  assert.equal(result.length, 1);
  assert.equal(result[0].marketId, '0xA');
});
