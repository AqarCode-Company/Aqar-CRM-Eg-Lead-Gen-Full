import { describe, expect, it } from 'vitest';
import { normalizeCategory, normalizeStatus, readTemplatePayload, templateVariables } from './messageTemplates.js';

/**
 * Meta's own words, turned into the four states the template screen draws, and the body pulled out of
 * the components it arrives in. A template that is not approved must never come out as approved: the
 * screen would then offer something Meta refuses to send.
 */
describe('normalizeStatus', () => {
  it('maps the four states and treats everything else as not approved', () => {
    expect(normalizeStatus('APPROVED')).toBe('approved');
    expect(normalizeStatus('REJECTED')).toBe('rejected');
    expect(normalizeStatus('PAUSED')).toBe('paused');
    expect(normalizeStatus('DISABLED')).toBe('paused');
    expect(normalizeStatus('PENDING')).toBe('pending');
    expect(normalizeStatus('IN_APPEAL')).toBe('pending');
    expect(normalizeStatus(undefined)).toBe('pending');
    expect(normalizeStatus('something_new')).toBe('pending');
  });
});

describe('normalizeCategory', () => {
  it('keeps the three categories the table allows', () => {
    expect(normalizeCategory('MARKETING')).toBe('marketing');
    expect(normalizeCategory('AUTHENTICATION')).toBe('authentication');
    expect(normalizeCategory('UTILITY')).toBe('utility');
    expect(normalizeCategory('unknown')).toBe('utility');
  });
});

describe('templateVariables', () => {
  it('lists placeholders in order without repeats', () => {
    expect(templateVariables('أهلاً {{1}}، حجزك {{2}} يوم {{1}}')).toEqual(['1', '2']);
    expect(templateVariables('مرحبا {{name}}')).toEqual(['name']);
    expect(templateVariables('بدون متغيرات')).toEqual([]);
  });
});

describe('readTemplatePayload', () => {
  it('reads the body out of components and keeps the refusal reason', () => {
    const templates = readTemplatePayload({
      data: [
        {
          id: '123',
          name: 'booking_confirmation',
          language: 'ar',
          category: 'UTILITY',
          status: 'APPROVED',
          components: [
            { type: 'HEADER', format: 'TEXT', text: 'تأكيد' },
            { type: 'BODY', text: 'أهلاً {{1}}، تم تأكيد حجزك في {{2}}.' },
            { type: 'FOOTER', text: 'AqarCode' },
          ],
        },
        {
          id: '456',
          name: 'promo',
          language: 'ar',
          category: 'MARKETING',
          status: 'REJECTED',
          rejected_reason: 'CONTENT_TOO_PROMOTIONAL',
          components: [{ type: 'BODY', text: 'خصم {{1}}%' }],
        },
      ],
    });
    expect(templates).toHaveLength(2);
    expect(templates[0]).toMatchObject({
      metaId: '123',
      name: 'booking_confirmation',
      status: 'approved',
      category: 'utility',
      body: 'أهلاً {{1}}، تم تأكيد حجزك في {{2}}.',
      variables: ['1', '2'],
    });
    expect(templates[1]).toMatchObject({
      status: 'rejected',
      rejectedReason: 'CONTENT_TOO_PROMOTIONAL',
      variables: ['1'],
    });
  });

  it('drops an entry with no name and survives a payload that is not a template list', () => {
    expect(readTemplatePayload({ data: [{ id: '1', status: 'APPROVED' }] })).toEqual([]);
    expect(readTemplatePayload({ error: { message: 'bad token' } })).toEqual([]);
    expect(readTemplatePayload(null)).toEqual([]);
  });
});
