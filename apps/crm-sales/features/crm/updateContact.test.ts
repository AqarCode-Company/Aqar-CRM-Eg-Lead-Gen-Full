// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from '@aqar/api-client';
import { updateContact } from './crmService';
import type { Contact } from './types';

const writes: string[] = [];

const contact: Contact = {
  id: 'cnt_1',
  ownerId: 'ws-1',
  companyId: 'cmp_1',
  fullName: 'Sara',
  jobTitle: 'Manager',
  phone: '0501234567',
  phoneE164: '+966501234567',
  email: null,
  hasWhatsapp: true,
  preferredLanguage: 'ar',
  isPrimary: true,
  notes: null,
  isDeleted: false,
  createdAt: null,
  updatedAt: null,
};
const input = {
  fullName: contact.fullName,
  jobTitle: contact.jobTitle,
  phone: contact.phone,
  email: contact.email,
  hasWhatsapp: contact.hasWhatsapp,
  preferredLanguage: contact.preferredLanguage,
  isPrimary: contact.isPrimary,
};

describe('updateContact', () => {
  beforeEach(() => {
    writes.length = 0;
    configureApiClient({ getToken: async () => 'token', markRejection: (error) => error, baseUrl: '/api/db' });
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      writes.push(init.body);
      return { ok: true, status: 200, text: async () => '{"ok":true}' } as unknown as Response;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends nothing when nothing changed', async () => {
    await updateContact('ws-1', 'owner', contact, input);
    expect(writes).toEqual([]);
  });

  it('leaves an untouched number in the international form it already had', async () => {
    // The default dialling code is Egypt's; rewriting this Saudi number with it would break calling.
    await updateContact('ws-1', 'owner', contact, { ...input, jobTitle: 'Owner' });
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain('"jobTitle":"Owner"');
    expect(writes[0]).not.toContain('phoneE164');
  });

  it('works out the international form of a new number', async () => {
    await updateContact('ws-1', 'owner', contact, { ...input, phone: '0509876543' }, '+966');
    expect(writes[0]).toContain('"phoneE164":"+966509876543"');
  });

  it('refuses a blank name before writing', async () => {
    await expect(updateContact('ws-1', 'owner', contact, { ...input, fullName: '  ' })).rejects.toThrow();
    expect(writes).toEqual([]);
  });
});
