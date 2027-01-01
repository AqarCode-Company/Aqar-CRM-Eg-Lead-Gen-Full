import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({
  authenticateRequest: vi.fn(),
  consumeApiRateLimit: vi.fn(),
  ensureWorkspaceFor: vi.fn(),
}));

import { authenticateRequest, consumeApiRateLimit } from './db.js';
import { fetchPublicSheetsCsv, handleEmailSend, handleSheetsFetch } from './apiHandlers.js';

const authenticateMock = vi.mocked(authenticateRequest);
const rateLimitMock = vi.mocked(consumeApiRateLimit);
const upstreamFetchMock = vi.fn();

afterEach(() => {
  vi.unstubAllGlobals();
});
const validBody = {
  to: 'sales@example.com',
  subject: 'AqarCode CRM follow-up',
  body: 'Thank you for your time.',
};

describe('handleSheetsFetch authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitMock.mockResolvedValue(true);
    upstreamFetchMock.mockReset();
    vi.stubGlobal('fetch', upstreamFetchMock);
  });

  it('rejects unauthenticated public-sheet proxy requests', async () => {
    authenticateMock.mockResolvedValue({
      status: 401,
      body: { error: 'Authentication required.' },
    });

    const result = await handleSheetsFetch(
      { url: 'https://docs.google.com/spreadsheets/d/sheet-id/edit' },
      {},
    );

    expect(result.status).toBe(401);
    expect(authenticateMock).toHaveBeenCalledWith({}, { requireVerifiedEmail: true });
    expect(upstreamFetchMock).not.toHaveBeenCalled();
  });


  it('rate-limits verified users before calling the Google Sheets upstream', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    rateLimitMock.mockResolvedValue(false);

    const result = await handleSheetsFetch(
      { url: 'https://docs.google.com/spreadsheets/d/sheet-id/edit' },
      { authorization: 'Bearer verified-token' },
    );

    expect(result.status).toBe(429);
    expect(rateLimitMock).toHaveBeenCalledWith('firebase-user-1', 'sheets-fetch', 30, 600);
    expect(upstreamFetchMock).not.toHaveBeenCalled();
  });

  it('follows only validated Google-owned HTTPS redirects and caps export bytes', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    const hostCheck = vi.fn(async () => true);
    upstreamFetchMock
      .mockResolvedValueOnce(new Response(null, {
        status: 302,
        headers: { location: 'https://doc-abc.googleusercontent.com/export.csv' },
      }))
      .mockResolvedValueOnce(new Response('name,price\nHotel,100', {
        status: 200,
        headers: { 'content-type': 'text/csv' },
      }));

    const result = await handleSheetsFetch(
      { url: 'https://docs.google.com/spreadsheets/d/sheet-id/edit' },
      { authorization: 'Bearer verified-token' },
      { fetcher: upstreamFetchMock as typeof fetch, hostCheck },
    );

    expect(result.status).toBe(200);
    expect(hostCheck).toHaveBeenNthCalledWith(1, 'docs.google.com');
    expect(hostCheck).toHaveBeenNthCalledWith(2, 'doc-abc.googleusercontent.com');
    expect(upstreamFetchMock).toHaveBeenCalledTimes(2);
    expect(upstreamFetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  it('rejects redirects outside the Google export host set before following them', async () => {
    const hostCheck = vi.fn(async () => true);
    upstreamFetchMock.mockResolvedValueOnce(new Response(null, {
      status: 302,
      headers: { location: 'http://127.0.0.1/admin' },
    }));

    const result = await fetchPublicSheetsCsv('https://docs.google.com/spreadsheets/d/sheet-id/export', {
      fetcher: upstreamFetchMock as typeof fetch,
      hostCheck,
    });

    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(upstreamFetchMock).toHaveBeenCalledOnce();
    expect(hostCheck).toHaveBeenCalledOnce();
  });

  it('rejects an oversized Google export before reading its response body', async () => {
    const hostCheck = vi.fn(async () => true);
    upstreamFetchMock.mockResolvedValueOnce(new Response(null, {
      status: 200,
      headers: {
        'content-type': 'text/csv',
        'content-length': String(5 * 1024 * 1024 + 1),
      },
    }));

    const result = await fetchPublicSheetsCsv('https://docs.google.com/spreadsheets/d/sheet-id/export', {
      fetcher: upstreamFetchMock as typeof fetch,
      hostCheck,
    });

    expect(result).toMatchObject({ ok: false, status: 413 });
  });

  it('rejects streamed Google exports that exceed the byte cap without content-length', async () => {
    const hostCheck = vi.fn(async () => true);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 1));
        controller.close();
      },
    });
    upstreamFetchMock.mockResolvedValueOnce(new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/csv' },
    }));

    const result = await fetchPublicSheetsCsv('https://docs.google.com/spreadsheets/d/sheet-id/export', {
      fetcher: upstreamFetchMock as typeof fetch,
      hostCheck,
    });

    expect(result).toMatchObject({ ok: false, status: 413 });
  });

  it('rejects unverified identities before attempting the upstream fetch', async () => {
    authenticateMock.mockResolvedValue({
      status: 403,
      body: { error: 'Verify your email address to continue.' },
    });

    const result = await handleSheetsFetch(
      { url: 'https://docs.google.com/spreadsheets/d/sheet-id/edit' },
      { authorization: 'Bearer unverified-token' },
    );

    expect(result.status).toBe(403);
    expect(upstreamFetchMock).not.toHaveBeenCalled();
  });
});

describe('handleEmailSend authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rateLimitMock.mockResolvedValue(true);
    vi.stubEnv('RESEND_API_KEY', '');
  });

  it('rejects requests without a valid Firebase session', async () => {
    authenticateMock.mockResolvedValue({
      status: 401,
      body: { error: 'Authentication required.' },
    });

    const result = await handleEmailSend(validBody, {});

    expect(result.status).toBe(401);
    expect(authenticateMock).toHaveBeenCalledWith({}, { requireVerifiedEmail: true });
  });

  it('rejects authenticated users whose email is not verified', async () => {
    authenticateMock.mockResolvedValue({
      status: 403,
      body: { error: 'Verify your email address to continue.' },
    });

    const result = await handleEmailSend(validBody, {
      authorization: 'Bearer unverified-token',
    });

    expect(result.status).toBe(403);
  });


  it('rate-limits verified users before attempting email handoff or delivery', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    rateLimitMock.mockResolvedValue(false);

    const result = await handleEmailSend(validBody, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(429);
    expect(rateLimitMock).toHaveBeenCalledWith('firebase-user-1', 'email-send', 10, 600);
  });


  it('fails closed with a safe response when the email rate-limit store is unavailable', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    rateLimitMock.mockRejectedValue(new Error('database connection details'));

    const result = await handleEmailSend(validBody, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(503);
    expect(JSON.stringify(result.body)).not.toContain('database connection details');
  });

  it('allows a verified user to use the configured client handoff mode', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);

    const result = await handleEmailSend(validBody, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ sent: false, mode: 'client_handoff' });
  });

  it('does not expose raw email-provider error messages to clients', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    vi.stubEnv('RESEND_API_KEY', 'test-resend-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'internal account policy and provider details' }),
    }));

    const result = await handleEmailSend(validBody, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(502);
    expect(result.body).toEqual({
      error: 'Email delivery could not be completed. Please try again later.',
    });
    expect(JSON.stringify(result.body)).not.toContain('internal account policy');
  });

  it('rejects oversized email payloads before contacting the provider', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);
    vi.stubEnv('RESEND_API_KEY', 'test-resend-key');
    vi.stubGlobal('fetch', upstreamFetchMock);

    const result = await handleEmailSend({
      ...validBody,
      body: 'x'.repeat(17 * 1024),
    }, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(413);
    expect(upstreamFetchMock).not.toHaveBeenCalled();
  });

  it('validates the recipient after authentication', async () => {
    authenticateMock.mockResolvedValue({
      uid: 'firebase-user-1',
      email: 'owner@example.com',
      emailVerified: true,
    } as never);

    const result = await handleEmailSend({ ...validBody, to: 'not-an-email' }, {
      authorization: 'Bearer verified-token',
    });

    expect(result.status).toBe(400);
  });
});
