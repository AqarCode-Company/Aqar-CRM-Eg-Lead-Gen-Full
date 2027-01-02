/**
 * Dakahlia real-estate & contracting coverage matrix — reader.
 *
 * The data lives in dakahliaRealEstateCoverage-1.tsv and dakahliaRealEstateCoverage-2.tsv as
 * plain text. Each part opens with a "الجزء X من Y" title line and repeats the header.
 * Same disk-read pattern as dakahliaVenues-1.tsv and its test: no TypeScript literals, so no
 * type signatures can drift from the data.
 */

import { readFileSync } from 'node:fs';

const PARTS = ['dakahliaRealEstateCoverage-1.tsv', 'dakahliaRealEstateCoverage-2.tsv'];

const read = (name: string): string[] =>
  readFileSync(new URL(name, import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);

const blocks = PARTS.map(read);

/** One header, then every matrix line across the two parts (part title lines dropped). */
export const DAKAHLIA_REAL_ESTATE_COVERAGE: string[] = [
  blocks[0]?.[1] ?? '',
  ...blocks.flatMap((lines) => lines.slice(2)),
].filter((line) => line.length > 0);

/** The same rows as one tab-separated document. */
export const DAKAHLIA_REAL_ESTATE_COVERAGE_TSV = DAKAHLIA_REAL_ESTATE_COVERAGE.join('\n');
