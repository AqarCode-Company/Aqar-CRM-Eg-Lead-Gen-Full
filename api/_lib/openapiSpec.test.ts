import { describe, expect, it } from 'vitest';
import { OPENAPI_SPEC } from './openapiSpec.js';

describe('Resend webhook OpenAPI responses', () => {
  it('documents malformed signing configuration as an operator error', () => {
    expect(OPENAPI_SPEC.paths['/api/webhooks/resend'].post.responses).toHaveProperty('503');
  });
});
