import { describe, expect, it } from 'vitest';
import { openApiDocumentUrl } from './apiDocUrl';

/**
 * The reports panel fetched the OpenAPI document from a path relative to the page, so a deployment
 * with the API on another origin asked the Next host for a route it does not have and reported the
 * document as unavailable.
 */
describe('openApiDocumentUrl', () => {
  it('follows an absolute API origin', () => {
    expect(openApiDocumentUrl('https://api.aqarcode.dev/api/db')).toBe(
      'https://api.aqarcode.dev/api/v1/openapi.json',
    );
  });

  it('stays relative when the API is served from the page origin', () => {
    expect(openApiDocumentUrl('/api/db')).toBe('/api/v1/openapi.json');
  });

  it('stays relative when nothing is configured', () => {
    expect(openApiDocumentUrl(undefined)).toBe('/api/v1/openapi.json');
    expect(openApiDocumentUrl('')).toBe('/api/v1/openapi.json');
  });
});
