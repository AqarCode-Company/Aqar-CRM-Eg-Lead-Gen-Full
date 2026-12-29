import { expect, it } from 'vitest';
import { commissionPiasters, parsePiasters } from './proposalCollections.js';

it('parses EGP to exact piasters and rejects invalid amounts', () => {
  expect(parsePiasters('100.10')).toBe(10010);
  expect(parsePiasters('0.01')).toBe(1);
  for (const amount of ['0', '-1', '1.001', '1e3', '', '10000000000']) expect(parsePiasters(amount)).toBeNull();
});

it('rounds cumulative commission in piasters and distinguishes no partner', () => {
  expect(commissionPiasters(10010, 750)).toBe(751);
  expect(commissionPiasters(8000, 750)).toBe(600);
  expect(commissionPiasters(999999999999, 10000)).toBe(999999999999);
  expect(commissionPiasters(100, null)).toBeNull();
});
