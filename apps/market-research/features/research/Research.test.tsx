// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import { ToastProvider } from '@aqar/ui/toast';
import type { ReactNode } from 'react';

const callApi = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const fetchScopeOptions = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi, fetchScopeOptions }));
vi.mock('@aqar/auth', () => ({ useAuth: () => ({ user: { uid: 'ws-1' } }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { setScope } from '@aqar/ui/shell/scope';
import { ResearchProjectView } from './ResearchProjectView';
import { ResearchReportView } from './ResearchReportView';
import { ResearchView } from './ResearchView';

const project = {
  id: 'p-1', title: 'Clinics market', summary: 'Who buys', scope: 'internal', status: 'active',
  companyId: null, companyName: null, ideaId: null, ideaTitle: null,
  market: null as string | null, marketAr: null as string | null, marketEn: null as string | null,
  place: null as string | null, direction: null as string | null, placeAr: null as string | null, placeEn: null as string | null,
  startsOn: '2026-12-01', dueOn: null,
  concludedAt: null as string | null, createdAt: '2026-12-01', updatedAt: '2026-12-01',
  questionCount: 1, openQuestionCount: 1, findingCount: 1,
};
const source = { id: 's-1', title: 'Ministry report', url: 'https://example.com/report', publisher: null };
const record = {
  project,
  items: [
    { id: 'q-1', kind: 'question', body: 'Who decides?', state: 'open', note: '' },
    { id: 'h-1', kind: 'hypothesis', body: 'Doctors decide', state: 'untested', note: '' },
  ],
  findings: [{ id: 'f-1', questionId: 'q-1', body: 'Managers sign', certainty: 'verified', createdAt: '2026-12-02', sources: [source] }],
  validations: [] as unknown[],
};
const brief = {
  clients: { total: 40, needSite: 25, siteUnknown: 3, noPhone: 0, contacted: 6 },
  competitors: { total: 5, noPrice: 2, stalePrice: 1, changedPrice: 0, lastPriceAt: null },
  sources: { total: 4, stale: 0 },
};
const found = {
  id: 'w-1', kind: 'prices', url: 'https://rival.example/prices', title: 'Rival prices', extract: 'From 12,000',
  publisher: 'rival.example', publishedAt: null, foundAt: '2026-12-27T20:00:00Z',
};
const web = { configured: true, runsLeft: 3, lastRunAt: '2026-12-27T20:00:00Z' as string | null, results: [found] as unknown[] };
let answers: Record<string, unknown> = {};

beforeEach(() => {
  answers = {
    'research-brief-links': { links: [] },
    'research-project-get': record,
    'research-projects-page': { projects: [project], hasMore: false },
    'evidence-library-page': { sources: [source], summary: {} },
    'ideas-page': { ideas: [{ id: 'idea-1', title: 'Booking sites' }] },
    'research-brief': brief,
    'web-search-results': web,
  };
  fetchScopeOptions.mockReset().mockResolvedValue({
    markets: [{ id: 'hotels', nameAr: 'فنادق', nameEn: 'Hotels', parentId: null }],
    countries: [{ id: 'eg', nameAr: 'مصر', nameEn: 'Egypt', parentId: null }],
    regions: [{ id: 'sinai', nameAr: 'جنوب سيناء', nameEn: 'South Sinai', parentId: null, countryId: 'eg', direction: 'east' }],
  });
  push.mockReset();
  callApi.mockReset().mockImplementation(async (action: string) => {
    const answer = answers[action];
    if (answer instanceof Error) throw answer;
    return answer ?? { id: 'new-1' };
  });
});
afterEach(() => {
  cleanup();
  setScope({ market: '', place: '' });
});

const open = (node: ReactNode, locale: 'ar' | 'en' = 'en') =>
  render(<I18nProvider initialLocale={locale}><ToastProvider>{node}</ToastProvider></I18nProvider>);
const refusal = (code: string) => Object.assign(new Error('refused'), { code });
const pick = async (dialog: HTMLElement, name: string, option: string) => {
  fireEvent.click(within(dialog).getByRole('combobox', { name }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
};

describe('the research list', () => {
  it('creates a project and opens it', async () => {
    answers['research-project-save'] = { id: 'p 2' };
    open(<ResearchView />);
    expect(await screen.findByText('Questions: 1 · Open: 1 · Findings: 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Title/ }), { target: { value: ' Schools ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/research/p%202'));
    expect(callApi).toHaveBeenCalledWith('research-project-save', {
      title: 'Schools', summary: '', scope: 'internal', companyId: null, ideaId: null, startsOn: null, dueOn: null,
      market: '', place: '', questions: expect.arrayContaining(['Who pays, and who makes the decision?']),
    });
  });

  it('starts without the basic questions when they are turned off', async () => {
    open(<ResearchView />);
    fireEvent.click(await screen.findByRole('button', { name: 'New project' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Title/ }), { target: { value: 'Schools' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Start with the basic questions' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const [, sent] = callApi.mock.calls.find(([action]) => action === 'research-project-save') ?? [];
    expect(sent).not.toHaveProperty('questions');
  });

  it('starts a hospitality study with sector questions and preserves the selected scope', async () => {
    setScope({ market: 'hotels', place: 'eg:east' });
    open(<ResearchView />);
    fireEvent.click(await screen.findByRole('button', { name: 'New project' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Title/ }), { target: { value: 'Hotel study' } });
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Start with hospitality questions' }));
    expect(within(dialog).getByRole('checkbox', { name: 'Start with the basic questions' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('research-project-save', expect.objectContaining({
      market: 'hotels', place: 'eg:east',
      questions: expect.arrayContaining([
        'Which property types and locations are in scope, and how are segments defined?',
        'What prices, billing units, dates and inclusions can be verified for competing offers?',
      ]),
    })));
    const [, sent] = callApi.mock.calls.find(([action]) => action === 'research-project-save') ?? [];
    expect(sent.questions).not.toContain('Who pays, and who makes the decision?');
  });

  it('uses Arabic hospitality questions and lets the user switch back to basic questions', async () => {
    open(<ResearchView />, 'ar');
    fireEvent.click(await screen.findByRole('button', { name: 'مشروع جديد' }));
    const dialog = await screen.findByRole('dialog');
    const hospitality = within(dialog).getByRole('checkbox', { name: 'ابدأ بأسئلة قطاع الضيافة' });
    fireEvent.click(hospitality);
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'ابدأ بالأسئلة الأساسية' }));
    expect(hospitality.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(hospitality);
    fireEvent.change(within(dialog).getByRole('textbox', { name: /العنوان/ }), { target: { value: 'بحث الفنادق' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('research-project-save', expect.objectContaining({
      questions: expect.arrayContaining(['إيه أنواع المنشآت والمواقع اللي بنبحثها، وإزاي بنحدد كل شريحة؟']),
    })));
  });

  it('starts a study from the idea an address names, once', async () => {
    window.history.replaceState(null, '', '/research?idea=idea-1');
    open(<ResearchView />);
    const dialog = await screen.findByRole('dialog');
    expect(window.location.search).toBe('');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Title/ }), { target: { value: 'Demand' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('research-project-save', expect.objectContaining({ ideaId: 'idea-1' })),
    );
  });

  it('reads the market and place in the header, and starts a new study on them', async () => {
    setScope({ market: 'hotels', place: 'eg:east' });
    answers['research-projects-page'] = {
      projects: [{ ...project, market: 'hotels', marketEn: 'Hotels', place: 'eg:east', direction: 'east', placeEn: 'Egypt' }],
      hasMore: false,
    };
    open(<ResearchView />);
    expect(await screen.findByText('Market: Hotels · Place: East · Egypt')).toBeTruthy();
    expect(callApi).toHaveBeenCalledWith('research-projects-page', expect.objectContaining({ market: 'hotels', place: 'eg:east' }));

    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Title/ }), { target: { value: 'Dahab' } });
    await pick(dialog, 'Governorate', 'South Sinai');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('research-project-save', expect.objectContaining({ market: 'hotels', place: 'sinai' })),
    );
  });

  it('keeps what a project stored when the market and place list cannot be read', async () => {
    fetchScopeOptions.mockRejectedValue(new Error('offline'));
    answers['research-project-get'] = { ...record, project: { ...project, market: 'hotels', place: 'sinai' } };
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit project' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/could not be loaded/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('research-project-save', expect.objectContaining({ id: 'p-1', market: 'hotels', place: 'sinai' })),
    );
  });

  it('tells an empty workspace from a filter that found nothing', async () => {
    answers['research-projects-page'] = { projects: [], hasMore: false };
    open(<ResearchView />);
    expect(await screen.findByText('No research project yet')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No project matches')).toBeTruthy();
  });

  it('says a failed read in Arabic and reads again', async () => {
    answers['research-projects-page'] = new Error('offline');
    open(<ResearchView />, 'ar');
    const retry = await screen.findByRole('button', { name: 'إعادة المحاولة' });
    answers['research-projects-page'] = { projects: [project], hasMore: false };
    fireEvent.click(retry);
    expect(await screen.findByText('Clinics market')).toBeTruthy();
  });
});

describe('one research project', () => {
  it('says what is held on its market and place, and links what is missing', async () => {
    answers['research-project-get'] = { ...record, project: { ...project, market: 'hotels', place: 'eg:east' } };
    open(<ResearchProjectView projectId="p-1" />);
    const link = await screen.findByRole('link', { name: 'Competitors with no recorded price: 2' });
    expect(link.getAttribute('href')).toBe('/competitors?market=hotels&place=eg%3Aeast');
    expect(callApi).toHaveBeenCalledWith('research-brief', { market: 'hotels', place: 'eg:east' });
    expect(screen.getByText('Clients whose website was never checked: 3')).toBeTruthy();
    expect(screen.queryByText(/Clients with no phone/)).toBeNull();
  });

  const studied = { ...record, project: { ...project, market: 'hotels', place: 'eg' } };

  it('searches the web once for a study that never was, and shows what came', async () => {
    answers['research-project-get'] = studied;
    answers['web-search-results'] = { ...web, lastRunAt: null, results: [] };
    answers['web-search-run'] = { added: 1, failedSearches: 0 };
    open(<ResearchProjectView projectId="p-1" />);
    await waitFor(() => expect(callApi).toHaveBeenCalledWith('web-search-run', { market: 'hotels', place: 'eg' }));
    await waitFor(() => expect(callApi.mock.calls.filter(([action]) => action === 'web-search-results')).toHaveLength(2));
    expect(callApi.mock.calls.filter(([action]) => action === 'web-search-run')).toHaveLength(1);
  });

  it.each([
    ['a study searched before', web],
    ['a workspace with no key', { ...web, configured: false, lastRunAt: null }],
    ['a day whose searches are used up', { ...web, runsLeft: 0, lastRunAt: null }],
  ])('does not search by itself for %s', async (_name, state) => {
    answers['research-project-get'] = studied;
    answers['web-search-results'] = state;
    open(<ResearchProjectView projectId="p-1" />);
    await screen.findByRole('link', { name: /Rival prices/ });
    expect(callApi).not.toHaveBeenCalledWith('web-search-run', expect.anything());
  });

  it('keeps a result and takes it off the list', async () => {
    answers['research-project-get'] = studied;
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep: Rival prices' }));
    await waitFor(() => expect(screen.queryByText('Rival prices')).toBeNull());
    expect(callApi).toHaveBeenCalledWith('web-search-decide', { ids: ['w-1'], decision: 'keep' });
  });

  it('says why a search was refused', async () => {
    answers['research-project-get'] = studied;
    answers['web-search-run'] = Object.assign(new Error('no'), { code: 'search_quota' });
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Search again' }));
    expect(await screen.findByText('The search plan is used up for this month.')).toBeTruthy();
  });

  it('asks for no figures when it names neither a market nor a place', async () => {
    open(<ResearchProjectView projectId="p-1" />);
    await screen.findByRole('button', { name: 'Edit project' });
    expect(callApi).not.toHaveBeenCalledWith('research-brief', expect.anything());
  });

  it('does not offer to save a verified finding before it cites a source', async () => {
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add: Finding' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Finding/ }), { target: { value: 'Prices rose' } });
    await pick(dialog, 'How certain', 'Verified');
    const save = within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: 'Ministry report' }));
    fireEvent.click(save);
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('research-finding-save', {
        projectId: 'p-1', body: 'Prices rose', certainty: 'verified', questionId: null, sourceIds: ['s-1'],
      }),
    );
  });

  it('records a test of a hypothesis against a finding', async () => {
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Record a test: Doctors decide' }));
    const dialog = await screen.findByRole('dialog');
    await pick(dialog, 'What it showed', 'Refuted');
    await pick(dialog, 'Based on the finding', 'Managers sign');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /What was tested/ }), { target: { value: 'Ten calls' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(callApi).toHaveBeenCalledWith('research-validation-save', {
        projectId: 'p-1', hypothesisId: 'h-1', findingId: 'f-1', outcome: 'refuted', note: 'Ten calls',
      }),
    );
  });

  it('says why a move was refused, and reads the project again', async () => {
    answers['research-project-transition'] = refusal('conclusion_required');
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Conclude' }));
    expect(await screen.findByText('Add a conclusion before you conclude the project.')).toBeTruthy();
    expect(callApi.mock.calls.filter(([action]) => action === 'research-project-get')).toHaveLength(2);
  });

  it('keeps what was typed when a save is refused', async () => {
    answers['research-item-save'] = refusal('project_closed');
    open(<ResearchProjectView projectId="p-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add: Question' }));
    const dialog = await screen.findByRole('dialog');
    const field = within(dialog).getByRole('textbox', { name: /^Text/ }) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: 'Who pays?' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(field.value).toBe('Who pays?');
  });

  it('offers no edit on a concluded project, only the way back in', async () => {
    answers['research-project-get'] = { ...record, project: { ...project, status: 'concluded', concludedAt: '2026-12-20T10:00:00Z' } };
    open(<ResearchProjectView projectId="p-1" />);
    expect(await screen.findByRole('button', { name: 'Reopen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Add|Edit|Delete|Record a test)/ })).toBeNull();
  });
});

describe('the research report', () => {
  it('prints how certain each finding is, and that an open project may change', async () => {
    open(<ResearchReportView projectId="p-1" />);
    expect(await screen.findByText('Managers sign (Verified)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ministry report' }).getAttribute('href')).toBe(source.url);
    expect(screen.getByText(/not concluded yet/)).toBeTruthy();
  });
});
