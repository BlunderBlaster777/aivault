import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceAppreciationToApy } from './morpho.js';

test('priceAppreciationToApy: no change in price -> 0 APY', () => {
  assert.equal(priceAppreciationToApy(1.05, 1.05, 3600), 0);
});

test('priceAppreciationToApy: 1-hour window, small appreciation, annualizes to a plausible APY', () => {
  // +0.0005% over 1 hour ~ annualizes to roughly (1+x)^(hours/year)
  const apy = priceAppreciationToApy(1.000005, 1.0, 3600);
  assert.ok(apy > 0.03 && apy < 0.06, `expected a plausible USDC-lending-range APY, got ${apy}`);
});

test('priceAppreciationToApy: negative return (share price dropped) -> negative APY', () => {
  const apy = priceAppreciationToApy(0.999, 1.0, 3600);
  assert.ok(apy < 0, `expected negative APY, got ${apy}`);
});

test('priceAppreciationToApy: is not wildly distorted by a tiny quantization step over a short window', () => {
  // This is the exact failure mode M0 flagged: a single USDC base-unit rounding
  // step (1e-6) on a ~$400M vault, diffed over a short window, can look like a
  // huge annualized rate. Comparing over the 1-hour lookback (not 5 min) should
  // keep this bounded to something plausible, not triple-digit APY.
  const pricePerShare = 1.1;
  const oneWeiStep = 1e-6;
  const apy = priceAppreciationToApy(pricePerShare + oneWeiStep, pricePerShare, 3600);
  assert.ok(apy < 1.0, `expected quantization noise to stay under 100% APY at 1h lookback, got ${apy}`);
});
