import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAssistantMessage, AssistantError } from './assistantService';

const mocks = vi.hoisted(() => ({ callApi: vi.fn() }));
vi.mock('@aqar/api-client', () => ({ callApi: mocks.callApi }));

describe('sendAssistantMessage', () => {
  // Block body on purpose: mockReset() returns the mock function, and a concise
  // arrow hands that function back to beforeEach, which runs it as the test's
  // cleanup. The mock is still rejecting at that point, so the cleanup calls it
  // and the raw 429 rejection surfaces as an unhandled rejection after the test.
  beforeEach(() => {
    mocks.callApi.mockReset();
  });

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

    const request = sendAssistantMessage({
      conversationId: null,
      providerId: null,
      modelId: 'openrouter/free',
      messages: [{ role: 'user', content: 'Hello' }],
    });

    try {
      await request;
      throw new Error('Expected the rate-limited request to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(AssistantError);
      expect(error).toMatchObject({ status: 429, rateLimit });
    }
  });
});
