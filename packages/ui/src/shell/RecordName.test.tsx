// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { RecordName, recordHref, type RecordSummary } from './RecordName';
import { ClientName } from './ClientName';

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('RecordName', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('opens each kind in the application that owns it', () => {
    expect(recordHref('proposal', 'p 1')).toMatch(/\/proposals\?proposal=p%201$/);
    expect(recordHref('project', 'x')).toMatch(/\/projects\?project=x$/);
    expect(recordHref('competitor', 'c')).toMatch(/\/competitors\/c$/);
    expect(recordHref('idea', 'i')).toMatch(/\/ideas\/i$/);
  });

  it('reads the summary on hover, names its status and facts in the reader’s language, and links to the record', async () => {
    const summary: RecordSummary = {
      status: 'issued',
      facts: [
        { field: 'client', type: 'text', value: 'فندق النيل' },
        { field: 'total', type: 'money', value: 15600 },
      ],
    };
    const load = vi.fn(async () => summary);
    render(
      <I18nProvider>
        <RecordName kind="proposal" id="p-1" name="CP-1" load={load} />
      </I18nProvider>,
    );
    const name = screen.getByRole('link', { name: 'CP-1' });
    expect(load).not.toHaveBeenCalled();
    fireEvent.pointerEnter(name, { pointerType: 'mouse' });
    await wait(400);
    expect(load).toHaveBeenCalledExactlyOnceWith('proposal', 'p-1');
    const card = screen.getByRole('dialog');
    expect(card.textContent).toContain('اتبعت');
    expect(card.textContent).toContain('فندق النيل');
    expect(card.textContent).toMatch(/15,600|١٥٬٦٠٠/);
    expect(screen.getByRole('link', { name: 'افتح عرض السعر' }).getAttribute('href')).toMatch(/proposal=p-1$/);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps one card open at a time, across client and record names', async () => {
    render(
      <I18nProvider>
        <ClientName companyId="c" name="عميل" load={vi.fn(async () => ({}) as never)} />
        <RecordName kind="idea" id="i" name="فكرة" load={vi.fn(async () => ({ status: null, facts: [] }))} />
      </I18nProvider>,
    );
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'عميل' }), { pointerType: 'mouse' });
    await wait(400);
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'فكرة' }), { pointerType: 'mouse' });
    await wait(400);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('ملخص فكرة');
  });
});
