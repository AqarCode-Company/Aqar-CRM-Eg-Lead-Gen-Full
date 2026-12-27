// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ClientName, type ClientSummary } from './ClientName';

const SUMMARY: ClientSummary = {
  marketAr: 'فنادق',
  marketEn: 'Hotels',
  placeAr: 'مصر',
  placeEn: 'Egypt',
  stageAr: 'تم التواصل',
  stageEn: 'Contacted',
  websiteStatus: 'none',
  phone: '+20 100 000 0000',
  contactName: null,
  lastContactAt: null,
  nextAction: null,
  nextActionDueAt: null,
  openDeals: 2,
};

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('ClientName', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const show = (props: Partial<Parameters<typeof ClientName>[0]> = {}) => {
    const load = vi.fn(async () => SUMMARY);
    render(
      <I18nProvider>
        <ClientName companyId="c 1" name="فندق النيل" load={load} {...props} />
      </I18nProvider>,
    );
    return load;
  };

  it('reads the summary only when hovered, and stays while the pointer moves onto the card', async () => {
    const load = show();
    const name = screen.getByRole('link', { name: 'فندق النيل' });
    expect(name.getAttribute('href')).toMatch(/\/companies\/c%201$/);
    expect(load).not.toHaveBeenCalled();
    fireEvent.pointerEnter(name, { pointerType: 'mouse' });
    await wait(400);
    expect(load).toHaveBeenCalledExactlyOnceWith('c 1');
    const card = screen.getByRole('dialog');
    expect(card.textContent).toContain('تم التواصل');
    expect(card.textContent).toContain('لا يوجد موقع');
    fireEvent.pointerLeave(name);
    fireEvent.pointerEnter(card);
    await wait(1000);
    expect(screen.queryByRole('dialog')).not.toBeNull();
    fireEvent.pointerLeave(card);
    await wait(1000);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens nothing on a touch, and closes on Escape', async () => {
    const load = show();
    const name = screen.getByRole('link', { name: 'فندق النيل' });
    fireEvent.pointerEnter(name, { pointerType: 'touch' });
    await wait(1000);
    expect(load).not.toHaveBeenCalled();
    fireEvent.pointerEnter(name, { pointerType: 'mouse' });
    await wait(400);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows one card at a time', async () => {
    show();
    show({ companyId: 'c2', name: 'فندق البحر' });
    for (const name of ['فندق النيل', 'فندق البحر']) {
      fireEvent.pointerEnter(screen.getByRole('link', { name }), { pointerType: 'mouse' });
      await wait(400);
      expect(screen.getByRole('dialog', { name: `ملخص ${name}` })).not.toBeNull();
    }
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('opens the record with the router of the application that owns it', async () => {
    const onOpen = vi.fn();
    show({ onOpen });
    fireEvent.pointerEnter(screen.getByRole('button', { name: 'فندق النيل' }), { pointerType: 'mouse' });
    await wait(400);
    fireEvent.click(screen.getByRole('link', { name: 'افتح بيانات العميل' }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('c 1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when the summary cannot be read, and still offers the record', async () => {
    show({ load: async () => Promise.reject(new Error('down')) });
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'فندق النيل' }), { pointerType: 'mouse' });
    await wait(400);
    expect(screen.getByRole('alert').textContent).toContain('معرفناش');
    expect(screen.getByRole('link', { name: 'افتح بيانات العميل' })).not.toBeNull();
  });
});
