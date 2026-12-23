import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAssistantMessage, AssistantError } from './assistantService';

const mocks = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@aqar/api-client', () => ({ callApi: mocks.callApi }));

describe('sendAssistantMessage', () => {
  beforeEach(() => mocks.callApi.mockReset());

  it('preserves rate-limit quota details from a non-2xx API response', async () => {
    const rateLimit = {
      limit: 20,
      remaining: 0,
      resetAt: '2026-12-23T03:00:00.000Z',
    };
    mocks.callApi.mockRejectedValue(
      Object.assign(new Error('Rate limit reached'), {
        status: 429,
        body: { error: 'Rate limit reached', rateLimit },
      }),
    );

    await expect(
      sendAssistantMessage({
        conversationId: null,
        providerId: null,
        modelId: 'openrouter/free',
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    ).rejects.toMatchObject({
      name: 'AssistantError',
      status: 429,
      rateLimit,
    });
    await expect(
      sendAssistantMessage({
        conversationId: null,
        providerId: null,
        modelId: 'openrouter/free',
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    ).rejects.toBeInstanceOf(AssistantError);
  });
});
