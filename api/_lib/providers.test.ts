import { describe, expect, it, vi } from 'vitest';
import {
  autoFreeModel,
  estimateCostUsd,
  listProviderModels,
  normalizeOpenAiCompatibleModel,
  safeProviderFetcher,
  testProviderConnection,
  validateBaseUrl,
  type ProviderConfig,
} from './providers.js';

const groq: ProviderConfig = {
  id: 'prov-groq',
  kind: 'openai_compatible',
  label: 'Groq',
  baseUrl: 'https://api.groq.com/openai/v1',
  key: 'gsk_test',
};

function jsonFetcher(payload: unknown, status = 200) {
  return vi.fn(async () =>
    new Response(JSON.stringify(payload), { status }),
  ) as unknown as typeof fetch;
}

describe('the generic OpenAI-compatible adapter', () => {
  it('accepts https base URLs only', () => {
    expect(validateBaseUrl('https://api.groq.com/openai/v1').ok).toBe(true);
    expect(validateBaseUrl('http://api.groq.com/openai/v1').ok).toBe(false);
    expect(validateBaseUrl('not a url').ok).toBe(false);
    // A local host is allowed for development.
    expect(validateBaseUrl('http://localhost:11434/v1').ok).toBe(true);
  });

  it('rejects private provider destinations before making an outbound request', async () => {
    const fetcher = vi.fn(async () => new Response('unexpected'));
    const hostCheck = vi.fn(async () => false);
    const safeFetch = safeProviderFetcher(fetcher as typeof fetch, {
      hostCheck,
      enforcePublicHost: true,
    });

    await expect(safeFetch('https://metadata.internal/latest/meta-data')).rejects.toThrow(/public https/i);
    expect(hostCheck).toHaveBeenCalledWith('metadata.internal');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not allow injected provider fetchers to bypass production SSRF checks', async () => {
    const previous = process.env.NODE_ENV;
    const fetcher = vi.fn(async () => new Response('unexpected'));
    const hostCheck = vi.fn(async () => true);
    try {
      process.env.NODE_ENV = 'production';
      const safeFetch = safeProviderFetcher(fetcher as typeof fetch, {
        hostCheck,
        enforcePublicHost: false,
      });

      await expect(safeFetch('https://provider.example/v1/models')).rejects.toThrow(/not allowed in production/i);
      expect(fetcher).not.toHaveBeenCalled();
      expect(hostCheck).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it('disables redirects and applies a bounded timeout for production provider calls', async () => {
    const fetcher = vi.fn(async () => new Response('ok'));
    const hostCheck = vi.fn(async () => true);
    const safeFetch = safeProviderFetcher(fetcher as typeof fetch, {
      hostCheck,
      enforcePublicHost: true,
    });

    await safeFetch('https://api.example.test/v1/models');

    expect(fetcher).toHaveBeenCalledWith(
      'https://api.example.test/v1/models',
      expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }),
    );
  });

  it('does not allow localhost provider endpoints in production', () => {
    const previous = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(validateBaseUrl('http://localhost:11434/v1').ok).toBe(false);
      expect(validateBaseUrl('https://127.0.0.1/v1').ok).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it('never invents a price for a provider that publishes none', () => {
    const model = normalizeOpenAiCompatibleModel({ id: 'llama-3.3-70b', context_window: 128000 }, groq);
    expect(model).not.toBeNull();
    expect(model!.priceKnown).toBe(false);
    expect(model!.free).toBe(false);
    expect(model!.promptPricePerMTok).toBeNull();
    expect(model!.contextLength).toBe(128000);
    expect(model!.providerLabel).toBe('Groq');
  });

  it('reads /models from the provider base URL', async () => {
    const fetcher = jsonFetcher({ data: [{ id: 'b' }, { id: 'a' }] });
    const models = await listProviderModels(groq, fetcher);
    expect(models.map((model) => model.id)).toEqual(['a', 'b']);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe(
      'https://api.groq.com/openai/v1/models',
    );
  });

  it('reports a provider that lists no models as a failure, not an empty success', async () => {
    const fetcher = jsonFetcher({ data: [] });
    await expect(listProviderModels(groq, fetcher)).rejects.toThrow(/no models/i);
  });

  it('proves a provider with a real call before it is saved', async () => {
    let calls = 0;
    const fetcher = vi.fn(async (url: string) => {
      calls += 1;
      if (String(url).endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b' }] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'pong' } }], usage: { prompt_tokens: 3, completion_tokens: 1 } }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const test = await testProviderConnection(groq, fetcher);
    expect(test.ok).toBe(true);
    expect(test.models).toBe(1);
    expect(test.reply).toBe('pong');
    expect(calls).toBe(2);
  });

  it('fails the test when the completion fails even if /models worked', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (String(url).endsWith('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'm' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 });
    }) as unknown as typeof fetch;
    const test = await testProviderConnection(groq, fetcher);
    expect(test.ok).toBe(false);
    expect(test.error).toContain('bad key');
  });
});

describe('cost accounting', () => {
  it('computes cost from published prices', () => {
    const cost = estimateCostUsd(
      { priceKnown: true, promptPricePerMTok: 3, completionPricePerMTok: 15 },
      { promptTokens: 1_000_000, completionTokens: 100_000 },
    );
    expect(cost).toBeCloseTo(4.5, 6);
  });

  it('returns null when the price is unknown rather than assuming zero', () => {
    expect(
      estimateCostUsd(
        { priceKnown: false, promptPricePerMTok: null, completionPricePerMTok: null },
        { promptTokens: 10, completionTokens: 10 },
      ),
    ).toBeNull();
  });

  it('marks the automatic free target as free and zero priced', () => {
    const model = autoFreeModel({ ...groq, kind: 'openrouter', id: 'p1', label: 'OpenRouter' });
    expect(model.id).toBe('openrouter/free');
    expect(model.free).toBe(true);
    expect(model.priceKnown).toBe(true);
    expect(model.providerId).toBe('p1');
  });
});

import { testCandidates } from './providers.js';
describe('connection test candidates', () => {
  const m = (id: string) => ({ id }) as never;
  it('skips embedding and image models, tries the preferred one first', () => {
    const ids = testCandidates(
      [m('models/embedding-001'), m('gemini-2.5-flash'), m('imagen-4'), m('gemini-3.5-flash-lite'), m('gemini-pro')],
      'gemini-pro',
    );
    expect(ids[0]).toBe('gemini-pro');
    expect(ids).not.toContain('models/embedding-001');
    expect(ids).not.toContain('imagen-4');
    expect(ids.indexOf('gemini-3.5-flash-lite')).toBeLessThan(ids.indexOf('gemini-2.5-flash'));
  });
});
