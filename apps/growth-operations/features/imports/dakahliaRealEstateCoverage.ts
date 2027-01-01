/**
 * Dakahlia real-estate and contracting coverage matrix: 38 units x 5 types = 190 cells.
 *
 * Two separate counts per cell: how many rows it carries and how many of those are
 * verified. A cell closes on a verified row or on a dated zero after every local unit of
 * that markaz has been swept village by village. The last row is a one-line Arabic
 * summary for a reviewer.
 *
 * Rows are arrays joined with a tab built from its code point, because the GitHub web
 * editor collapses literal tab characters.
 */

import { DAKAHLIA_REAL_ESTATE_COVERAGE_PART_1 } from './dakahliaRealEstateCoverage-1';
import { DAKAHLIA_REAL_ESTATE_COVERAGE_PART_2 } from './dakahliaRealEstateCoverage-2';
import { DAKAHLIA_REAL_ESTATE_COVERAGE_PART_3 } from './dakahliaRealEstateCoverage-3';

const LF = String.fromCharCode(10);

export const DAKAHLIA_REAL_ESTATE_COVERAGE: string[] = [
  ...DAKAHLIA_REAL_ESTATE_COVERAGE_PART_1,
  ...DAKAHLIA_REAL_ESTATE_COVERAGE_PART_2,
  ...DAKAHLIA_REAL_ESTATE_COVERAGE_PART_3,
];

export const DAKAHLIA_REAL_ESTATE_COVERAGE_TSV = DAKAHLIA_REAL_ESTATE_COVERAGE.join(LF);
