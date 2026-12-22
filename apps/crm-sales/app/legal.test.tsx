import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import PrivacyPolicyPage from './privacy-policy/page';
import TermsPage from './terms/page';
import DataDeletionPage from './data-deletion/page';
import DataDeletionConfirmedPage from './data-deletion/confirmed/page';

const pages = [
  ['privacy-policy', PrivacyPolicyPage],
  ['terms', TermsPage],
  ['data-deletion', DataDeletionPage],
  ['data-deletion/confirmed', DataDeletionConfirmedPage],
] as const;

describe('public legal routes', () => {
  afterEach(cleanup);

  it.each(pages)('renders %s inside the public shell', (_path, Page) => {
    render(<Page />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('AqarCode');
    expect(text.length).toBeGreaterThan(200);
  });
});
