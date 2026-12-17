import { describe, expect, it } from 'vitest';
import { mediaConfig, mediaKey, signPutObject } from './mediaStore';

/**
 * Storage is configured by environment and nothing else. The failure this prevents is the quiet one:
 * a missing variable falling back to local disk on a serverless function, where the file is gone on
 * the next invocation and the inbox shows a message whose picture vanished.
 */
describe('media storage configuration', () => {
  const full = {
    S3_ENDPOINT: 'https://s3.example.test',
    S3_REGION: 'eu-central-1',
    S3_BUCKET: 'aqar-media',
    S3_ACCESS_KEY_ID: 'key',
    S3_SECRET_ACCESS_KEY: 'secret',
  };

  it('fails closed, naming every variable that is missing', () => {
    const result = mediaConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('media_not_configured');
      expect(result.missing).toEqual([
        'S3_ENDPOINT',
        'S3_REGION',
        'S3_BUCKET',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
      ]);
    }
  });

  it('refuses a blank value as firmly as a missing one', () => {
    const result = mediaConfig({ ...full, S3_BUCKET: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.missing).toEqual(['S3_BUCKET']);
  });

  it('accepts a complete set and normalises the endpoint', () => {
    const result = mediaConfig({ ...full, S3_ENDPOINT: 'https://s3.example.test/' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.config.endpoint).toBe('https://s3.example.test');
  });

  it('names a key that cannot collide or escape its prefix', () => {
    expect(mediaKey('acct-1', 'media/../../etc', 'image/jpeg')).toBe('whatsapp/acct-1/media_.._.._etc.jpeg');
    expect(mediaKey('acct-1', 'm2', null)).toBe('whatsapp/acct-1/m2.bin');
  });
});

describe('the signed upload', () => {
  it('signs a deterministic request for a fixed clock', () => {
    const signed = signPutObject({
      config: {
        endpoint: 'https://s3.example.test',
        region: 'eu-central-1',
        bucket: 'aqar-media',
        accessKeyId: 'AKIDEXAMPLE',
        secretAccessKey: 'secret',
      },
      key: 'whatsapp/acct-1/m1.jpeg',
      body: Buffer.from('hello'),
      contentType: 'image/jpeg',
      now: new Date('2026-12-17T10:00:00Z'),
    });
    expect(signed.url).toBe('https://s3.example.test/aqar-media/whatsapp/acct-1/m1.jpeg');
    expect(signed.headers['x-amz-date']).toBe('20261217T100000Z');
    expect(signed.headers.authorization).toContain('Credential=AKIDEXAMPLE/20261217/eu-central-1/s3/aws4_request');
    expect(signed.headers.authorization).toContain('SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date');
    expect(signed.headers['x-amz-content-sha256']).toHaveLength(64);
  });
});
