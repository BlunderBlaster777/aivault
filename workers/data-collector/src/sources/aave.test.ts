import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liquidityRateRayToApy } from './aave.js';

const RAY = 10n ** 27n;

test('liquidityRateRayToApy: 0 rate -> 0 APY', () => {
  assert.equal(liquidityRateRayToApy(0n), 0);
});

test('liquidityRateRayToApy: 3% linear APR compounds to a slightly higher APY', () => {
  const threePercentRay = (RAY * 3n) / 100n;
  const apy = liquidityRateRayToApy(threePercentRay);
  // continuous compounding of 3% APR should land just above 3%, not below
  assert.ok(apy > 0.03, `expected apy > 0.03, got ${apy}`);
  assert.ok(apy < 0.0305, `expected apy < 0.0305 (sanity bound), got ${apy}`);
});

test('liquidityRateRayToApy: matches the live on-chain reading observed during M1 (~3.02% APR)', () => {
  // Captured from a real getReserveData() call against Aave v3 Base Pool via public RPC.
  const observedRay = 30189488303225171992064353n;
  const apy = liquidityRateRayToApy(observedRay);
  assert.ok(apy > 0.03 && apy < 0.032, `expected ~3.06% APY, got ${apy}`);
});
