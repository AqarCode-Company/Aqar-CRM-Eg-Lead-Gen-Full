import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const listCompetitors = vi.fn();
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ user: { uid: 'ws-1', email: 'owner@example.com' } }),
}));
vi.mock('./competitorService', () => ({
  listCompetitors: (...args: unknown[]) => listCompetitors(...args),
}));

const { CompetitorSettingsView } = await import('./CompetitorSettingsView');

function renderView() {
  return render(
    <I18nProvider>
      <CompetitorSettingsView refreshTick={0} />
    </I18nProvider>,
  );
}

describe('migrated competitor settings', () => {
  beforeEach(() => {
    listCompetitors.mockReset();
  });

  afterEach(cleanup);

  it('renders the module settings heading with an empty roster', async () => {
    listCompetitors.mockResolvedValue([]);
    renderView();
    expect(await screen.findByText('إعدادات الوحدة')).toBeTruthy();
  });
});
