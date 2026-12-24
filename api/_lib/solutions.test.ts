import { describe, expect, it } from 'vitest';
import {
  BRIEF_STATUSES,
  FEASIBILITY_VERDICTS,
  REQUIREMENT_PRIORITIES,
  RISK_SEVERITIES,
  oneOf,
} from './solutions.js';

/**
 * The enum guard the three save actions share.
 *
 * A status, a verdict, a priority or a severity arrives from a form, and the database check
 * constraint would reject anything else - but with a 500 and a constraint name instead of a
 * sentence. `oneOf` keeps the refusal in the API's own words and, when the field is absent, keeps
 * the value the row already has.
 */
describe('solution field enums', () => {
  it('accepts every value the schema allows', () => {
    for (const status of BRIEF_STATUSES) expect(oneOf(status, BRIEF_STATUSES, 'draft')).toBe(status);
    for (const verdict of FEASIBILITY_VERDICTS) expect(oneOf(verdict, FEASIBILITY_VERDICTS, 'unknown')).toBe(verdict);
    for (const priority of REQUIREMENT_PRIORITIES) expect(oneOf(priority, REQUIREMENT_PRIORITIES, 'should')).toBe(priority);
    for (const severity of RISK_SEVERITIES) expect(oneOf(severity, RISK_SEVERITIES, 'medium')).toBe(severity);
  });

  it('falls back rather than passing an unknown value to the database', () => {
    expect(oneOf('submitted', BRIEF_STATUSES, 'draft')).toBe('draft');
    expect(oneOf('maybe', FEASIBILITY_VERDICTS, 'unknown')).toBe('unknown');
    expect(oneOf(undefined, REQUIREMENT_PRIORITIES, 'should')).toBe('should');
    expect(oneOf(7, RISK_SEVERITIES, 'medium')).toBe('medium');
  });

  it('trims what the form sent', () => {
    expect(oneOf('  approved  ', BRIEF_STATUSES, 'draft')).toBe('approved');
  });
});
