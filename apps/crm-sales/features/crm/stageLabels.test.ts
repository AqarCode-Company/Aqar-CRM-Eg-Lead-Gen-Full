import { describe, expect, it } from 'vitest';
import { stageLabel } from './stageLabels';

/**
 * A code is not a label. The workspace's own names win, the shipped names come next, and the raw code
 * never reaches the screen: printing "proposal" inside an Arabic chart is the enum defect again.
 */
describe('stageLabel', () => {
  const stages = [{ code: 'proposal_demo', nameAr: 'عرض سعر / ديمو', nameEn: 'Proposal / Demo' }];

  it('uses the workspace name when the stage exists', () => {
    expect(stageLabel('proposal_demo', stages, 'ar')).toBe('عرض سعر / ديمو');
    expect(stageLabel('proposal_demo', stages, 'en')).toBe('Proposal / Demo');
  });

  it('names a code the workspace list is missing instead of printing it', () => {
    expect(stageLabel('proposal', stages, 'ar')).toBe('عرض سعر');
    expect(stageLabel('negotiation', [], 'ar')).toBe('تفاوض');
  });

  it('never returns the raw code, even for one it has never seen', () => {
    const label = stageLabel('some_new_code', stages, 'ar');
    expect(label).not.toContain('some_new_code');
    expect(label).toBe('مرحلة أخرى');
  });

  it('has a word for a row with no stage at all', () => {
    expect(stageLabel(null, stages, 'ar')).toBe('بدون مرحلة');
  });
});
