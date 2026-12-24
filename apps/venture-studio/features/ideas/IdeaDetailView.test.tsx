import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { Idea } from './ideaService';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'owner-1' } }) }));

const { IdeaDetailView } = await import('./IdeaDetailView');

const idea: Idea = {
  id: 'idea-1',
  title: 'فكرة الاختبار',
  summary: 'ملخص',
  problemStatement: null,
  hypothesis: null,
  targetAudience: null,
  expectedValue: null,
  origin: 'user',
  originDetail: null,
  sectorId: 'sec-hotels',
  companyId: null,
  priority: 40,
  status: 'under_review',
  decisionReason: null,
  validationNotes: null,
  convertedType: null,
  convertedId: null,
  convertedTitle: null,
  convertedAt: null,
  sector: { id: 'sec-hotels', nameAr: 'الفنادق', nameEn: 'Hotels' },
  evaluation: {
    impact: 4,
    confidence: 3,
    effort: 2,
    score: 38.4,
    sectorId: 'sec-hotels',
    notes: 'تستاهل',
    evaluatedAt: '2026-12-24T10:00:00.000Z',
    evaluatedBy: 'owner@example.invalid',
  },
  evaluationSector: { id: 'sec-hotels', nameAr: 'الفنادق', nameEn: 'Hotels' },
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-24T10:00:00.000Z',
};

function renderView() {
  return render(
    <I18nProvider>
      <ToastProvider>
        <IdeaDetailView ideaId="idea-1" />
      </ToastProvider>
    </I18nProvider>,
  );
}

/** The three reads the screen makes, in the order it makes them. */
function mockReads() {
  callApi.mockImplementation(async (action: string) => {
    if (action === 'idea-get') return { idea };
    if (action === 'query') {
      return { docs: [{ id: 'sec-hotels', data: { nameAr: 'الفنادق', nameEn: 'Hotels' } }] };
    }
    if (action === 'audit-history') {
      return {
        entries: [
          {
            id: 'audit-1',
            action: 'idea_evaluated',
            entity: 'idea',
            entityId: 'idea-1',
            actorType: 'user',
            actorLabel: 'owner@example.invalid',
            changedFields: ['evaluation_impact'],
            previousValues: { evaluation_impact: 3 },
            newValues: { evaluation_impact: 4 },
            createdAt: '2026-12-24T10:00:00.000Z',
          },
        ],
        hasMore: false,
        nextCursor: null,
      };
    }
    if (action === 'attachments-page') {
      return {
        attachments: [
          {
            id: 'att-1',
            fileName: 'دراسة.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2048,
            notes: null,
            externalUrl: null,
            uploadedBy: 'owner@example.invalid',
            createdAt: '2026-12-24T11:00:00.000Z',
            downloadUrl: 'http://127.0.0.1:9000/bucket/file?X-Amz-Signature=abc',
          },
        ],
        maxBytes: 5 * 1024 * 1024,
      };
    }
    if (action === 'idea-evaluate') return { idea };
    throw new Error(`unexpected action ${action}`);
  });
}

describe('IdeaDetailView', () => {
  beforeEach(() => {
    callApi.mockReset();
    mockReads();
  });

  afterEach(cleanup);

  it('shows the stored score and the sector it was scored against', async () => {
    renderView();
    expect(await screen.findByText('فكرة الاختبار')).toBeTruthy();
    // 38.4 out of 100, given against the Hotels sector of the taxonomy.
    expect(await screen.findByText('38.4')).toBeTruthy();
    expect(screen.getByText('/ 100')).toBeTruthy();
    expect(screen.getAllByText('الفنادق').length).toBeGreaterThan(0);
    expect(callApi).toHaveBeenCalledWith('idea-get', { id: 'idea-1' });
  });

  it('saves an evaluation through the idea-evaluate action', async () => {
    renderView();
    await screen.findByText('فكرة الاختبار');
    fireEvent.click(screen.getByText('حفظ التقييم'));

    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith(
        'idea-evaluate',
        expect.objectContaining({ id: 'idea-1', impact: 4, confidence: 3, effort: 2, sectorId: 'sec-hotels' }),
      ),
    );
  });

  it('shows who changed what and when on the history tab', async () => {
    renderView();
    await screen.findByText('فكرة الاختبار');
    fireEvent.click(screen.getByRole('tab', { name: /السجل/ }));

    expect(await screen.findByText('تقييم الفكرة')).toBeTruthy();
    expect(screen.getByText(/owner@example\.invalid/)).toBeTruthy();
    expect(screen.getByText(/evaluation_impact/)).toBeTruthy();
    expect(screen.getByText(/3 → 4/)).toBeTruthy();
  });

  it('lists the attachments on the attachments tab with a way to open each one', async () => {
    renderView();
    await screen.findByText('فكرة الاختبار');
    fireEvent.click(screen.getByRole('tab', { name: /المرفقات/ }));

    expect(await screen.findByText('دراسة.pdf')).toBeTruthy();
    const link = screen.getByRole('link', { name: /فتح/ });
    expect(link.getAttribute('href')).toContain('X-Amz-Signature=');
  });
});
