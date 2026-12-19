import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * The alert rules are data, so they can be checked like data: every rule names a severity, a summary
 * and a runbook step, and no rule is written in a way that can only fire for ever.
 */
describe('ops/alerts.json', () => {
  const { rules } = JSON.parse(readFileSync('ops/alerts.json', 'utf8'));

  it('has rules, each with an owner-facing summary and a runbook', () => {
    expect(rules.length).toBeGreaterThan(2);
    for (const rule of rules) {
      expect(rule.name).toMatch(/^[A-Z][A-Za-z]+$/);
      expect(['page', 'ticket']).toContain(rule.severity);
      expect(rule.summary.length).toBeGreaterThan(20);
      expect(rule.runbook.length).toBeGreaterThan(30);
    }
  });

  it('never fires on a bare counter that only goes up', () => {
    // A rule like `some_counter > 0` fires for ever after one failure, which is how alerting becomes
    // noise nobody reads. Every rule is a rate or a quantile over a window.
    for (const rule of rules) {
      const isRate = rule.expr.includes('rate(') || rule.expr.includes('histogram_quantile(');
      expect(isRate, `${rule.name}: ${rule.expr}`).toBe(true);
    }
  });

  it('has a unique name per rule', () => {
    expect(new Set(rules.map((rule: { name: string }) => rule.name)).size).toBe(rules.length);
  });
});
