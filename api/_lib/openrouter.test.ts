import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from './__fixtures__/openrouter-catalogue.json';
import {
  AUTO_FREE_MODEL,
  chatCompletion,
  fetchAccount,
  chatModels,
  clearCatalogueCache,
  fetchCatalogueModels,
  getCatalogue,
  hasNonTokenPrice,
  isFreePricing,
  looksLikeOpenRouterKey,
  maskKey,
  normalizeModel,
  readRateLimit,
} from './openrouter.js';

/** A fetch that answers the catalogue pages from the recorded live payload. */
function catalogueFetcher(pages = fixture) {
  const calls: string[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    const href = String(url);
    calls.push(href);
    const body = href.includes('offset=2') ? pages.page2 : pages.page1;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe('openrouter catalogue', () => {
  beforeEach(() => {
    clearCatalogueCache();
  });

  it('classifies free by price, not by name', () => {
    // A model that charges nothing per token but charges per request is not free.
    expect(isFreePricing({ prompt: '0', completion: '0', request: '0.1' })).toBe(false);
    expect(hasNonTokenPrice({ prompt: '0', completion: '0', request: '0.1' })).toBe(true);
    expect(isFreePricing({ prompt: '0', completion: '0' })).toBe(true);
    expect(isFreePricing({ prompt: '0.000001', completion: '0' })).toBe(false);
    // A non-numeric entry is a provider price table, not this model's price.
    expect(isFreePricing({ prompt: '0', completion: '0', overrides: { openai: '1' } })).toBe(true);
  });

  it('normalizes the live payload into per-million prices and modalities', () => {
    const paid = fixture.page1.data.find((model) => model.id === 'juice/juice-1');
    const normalized = normalizeModel(paid as never);
    expect(normalized).not.toBeNull();
    expect(normalized!.free).toBe(false);
    expect(normalized!.promptPricePerMTok).toBeCloseTo(
      Number.parseFloat(String(paid!.pricing!.prompt)) * 1_000_000,
      6,
    );
    expect(normalized!.contextLength).toBe(paid!.context_length);
    expect(normalized!.inputModalities).toContain('text');
  });

  it('marks a zero-token-price model that charges per request as paid', () => {
    const lyria = fixture.page2.data.find((model) => model.id === 'google/lyria-4');
    const normalized = normalizeModel(lyria as never);
    expect(normalized!.free).toBe(false);
    expect(normalized!.hasNonTokenPrice).toBe(true);
  });

  it('follows pagination and keeps every page', async () => {
    const { fetcher, calls } = catalogueFetcher();
    const result = await fetchCatalogueModels(fetcher);
    expect(calls).toHaveLength(2);
    expect(result.models).toHaveLength(3);
    expect(result.totalCount).toBe(3);
  });

  it('caches the catalogue and refreshes on demand', async () => {
    const { fetcher, calls } = catalogueFetcher();
    const first = await getCatalogue({ fetcher, now: 1_000 });
    expect(first.fromCache).toBe(false);
    const second = await getCatalogue({ fetcher, now: 2_000 });
    expect(second.fromCache).toBe(true);
    expect(calls).toHaveLength(2); // one page each, only the first call
    const forced = await getCatalogue({ fetcher, now: 3_000, force: true });
    expect(forced.fromCache).toBe(false);
    expect(calls).toHaveLength(4);
  });

  it('drops models that cannot hold a text conversation', async () => {
    const { fetcher } = catalogueFetcher();
    const { models } = await fetchCatalogueModels(fetcher);
    const ids = chatModels(models).map((model) => model.id);
    expect(ids).toContain('juice/juice-1');
    expect(ids).not.toContain('google/lyria-4');
  });
});

describe('openrouter chat', () => {
  it('returns text and usage on success', async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'مرحبا' } }],
          usage: { prompt_tokens: 12, completion_tokens: 7 },
        }),
        { status: 200, headers: { 'x-ratelimit-remaining': '41', 'x-ratelimit-limit': '50' } },
      ),
    ) as unknown as typeof fetch;
    const result = await chatCompletion({
      key: 'sk-or-v1-test',
      model: 'juice/juice-1',
      messages: [{ role: 'user', content: 'hi' }],
      fetcher,
    });
    expect(result.ok).toBe(true);
    expect(result.text).toBe('مرحبا');
    expect(result.usage).toEqual({ promptTokens: 12, completionTokens: 7 });
    expect(result.rateLimit.remaining).toBe(41);
    expect(result.rateLimit.limit).toBe(50);
  });

  it('reports a rate limit instead of retrying into it', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'Rate limit exceeded: free-models-per-day' } }), {
        status: 429,
        headers: { 'x-ratelimit-remaining': '0', 'retry-after': '60' },
      }),
    ) as unknown as typeof fetch;
    const result = await chatCompletion({
      key: 'sk-or-v1-test',
      model: 'scaledown/toolcall-fast:free',
      messages: [{ role: 'user', content: 'hi' }],
      fetcher,
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(429);
    expect(result.error).toContain('Rate limit');
    expect(result.rateLimit.remaining).toBe(0);
    expect(result.rateLimit.resetAt).not.toBeNull();
  });

  it('never echoes the key back', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
    ) as unknown as typeof fetch;
    const result = await chatCompletion({
      key: 'sk-or-v1-secretsecretsecret',
      model: 'juice/juice-1',
      messages: [{ role: 'user', content: 'hi' }],
      fetcher,
    });
    expect(JSON.stringify(result)).not.toContain('sk-or-v1-secretsecretsecret');
  });
});

describe('openrouter account and free-pool reality', () => {
  it('reads the account quota from the provider rather than assuming it', async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            is_free_tier: true,
            usage: 0,
            limit_remaining: null,
            free_model_daily_requests: { used: 7, limit: 50 },
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const account = await fetchAccount('sk-or-v1-test', fetcher);
    expect(account).toEqual({
      isFreeTier: true,
      usage: 0,
      limitRemaining: null,
      freeModelDaily: { used: 7, limit: 50 },
    });
  });

  it('reports an unreachable account endpoint as unknown, not as zero', async () => {
    const fetcher = vi.fn(async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    expect(await fetchAccount('sk-or-v1-test', fetcher)).toBeNull();
  });

  it('uses the reasoning text when content is null, and says so', async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: null, reasoning: 'نص التفكير' }, finish_reason: 'length' }],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const result = await chatCompletion({
      key: 'sk-or-v1-test',
      model: AUTO_FREE_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      fetcher,
    });
    expect(result.ok).toBe(true);
    expect(result.text).toBe('نص التفكير');
    expect(result.fromReasoning).toBe(true);
    expect(result.finishReason).toBe('length');
  });

  it('sends the automatic free target as given', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
    ) as unknown as typeof fetch;
    await chatCompletion({
      key: 'sk-or-v1-test',
      model: AUTO_FREE_MODEL,
      messages: [{ role: 'user', content: 'hi' }],
      fetcher,
    });
    const body = JSON.parse((fetcher.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body.model).toBe('openrouter/free');
  });
});

describe('openrouter helpers', () => {
  it('masks a key down to a hint', () => {
    const masked = maskKey('sk-or-v1-abcdefghijklmnopqrstuvwxyz1234');
    expect(masked).toContain('…');
    expect(masked).not.toContain('abcdefghijklmnop');
    expect(maskKey('short')).toBe('****');
  });

  it('accepts only the OpenRouter key shape', () => {
    expect(looksLikeOpenRouterKey('sk-or-v1-abcdefghijklmnopqrstuvwx')).toBe(true);
    expect(looksLikeOpenRouterKey('sk-ant-api03-abcdefghijklmnop')).toBe(false);
    expect(looksLikeOpenRouterKey('')).toBe(false);
  });

  it('reads the reset time from a seconds value', () => {
    const limit = readRateLimit(new Headers({ 'x-ratelimit-reset': '30' }));
    expect(limit.resetAt).not.toBeNull();
    expect(Date.parse(limit.resetAt!)).toBeGreaterThan(Date.now());
  });
});
