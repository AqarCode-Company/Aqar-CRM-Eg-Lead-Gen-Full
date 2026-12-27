// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('@aqar/api-client', () => ({ callApi }));

import { SolutionVersionsPanel } from './SolutionVersionsPanel';
import { compareSnapshots, type SolutionVersion, type VersionSnapshot } from './solutionVersions';

const snapshot = (overrides: Partial<VersionSnapshot> = {}): VersionSnapshot => ({
  brief: {
    title: 'Invoices', problem: 'Slow', proposedSolution: '', scopeIncluded: '', scopeExcluded: 'Payroll',
    feasibilityVerdict: 'unknown', feasibilityNotes: '', status: 'draft',
  },
  requirements: [{ id: 'r1', statement: 'Arabic PDF', kind: 'non_functional', priority: 'must' }],
  risks: [], features: [], blueprint: null, steps: [],
  ...overrides,
});
const version = (versionNo: number, value: VersionSnapshot | null): SolutionVersion =>
  ({ id: `v${versionNo}`, versionNo, kind: 'version', label: `Take ${versionNo}`, snapshot: value });

let detail: Record<string, unknown>;
beforeEach(() => {
  detail = { versions: [] };
  callApi.mockReset();
  callApi.mockImplementation(async (action: string) => (action === 'solution-brief-get' ? detail : {}));
});
afterEach(cleanup);

async function compare(a: VersionSnapshot | null, b: VersionSnapshot | null) {
  detail = { versions: [version(2, b), version(1, a)] };
  render(<SolutionVersionsPanel briefId="b1" locale="en" />);
  for (const [picker, option] of [['First version', 'v1 · Take 1'], ['Second version', 'v2 · Take 2']]) {
    fireEvent.click(await screen.findByRole('combobox', { name: picker }));
    fireEvent.click(await screen.findByRole('option', { name: option }));
  }
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
}

describe('compareSnapshots', () => {
  it('matches rows by id and leaves out what did not change', () => {
    const before = snapshot();
    const after = snapshot({
      requirements: before.requirements.map((r) => ({ ...r, priority: 'could' })),
      risks: [{ id: 'k1', description: 'Late', severity: 'high', mitigation: '' }],
    });
    expect(compareSnapshots(before, before)).toEqual({ fields: [], lists: [] });
    expect(compareSnapshots(before, after)).toEqual({
      fields: [],
      lists: [
        { list: 'requirements', id: 'r1', first: ['Arabic PDF', 'non_functional', 'must'], second: ['Arabic PDF', 'non_functional', 'could'] },
        { list: 'risks', id: 'k1', first: undefined, second: ['Late', 'high', ''] },
      ],
    });
  });
});

describe('the versions panel', () => {
  it('will not save a version without a name', async () => {
    render(<SolutionVersionsPanel briefId="b1" locale="en" />);
    fireEvent.change(screen.getByLabelText('Version or alternative name'), { target: { value: '   ' } });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save version' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save alternative' }).disabled).toBe(true);
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(1));
  });

  it('shows a failed save and keeps the name that was typed', async () => {
    render(<SolutionVersionsPanel briefId="b1" locale="en" />);
    const name = screen.getByLabelText<HTMLInputElement>('Version or alternative name');
    fireEvent.change(name, { target: { value: 'Take one' } });
    callApi.mockRejectedValueOnce(new Error('save failed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save version' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(name.value).toBe('Take one');
  });

  it('shows a failed load', async () => {
    callApi.mockRejectedValueOnce(new Error('load failed'));
    render(<SolutionVersionsPanel briefId="b1" locale="en" />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('compares the excluded scope and each changed row, in words and not stored values', async () => {
    const after = snapshot({ requirements: [] });
    after.brief.scopeExcluded = 'Payroll and stock';
    await compare(snapshot(), after);
    expect(screen.getByText('v1 · Payroll')).toBeTruthy();
    expect(screen.getByText('v2 · Payroll and stock')).toBeTruthy();
    expect(screen.getByText('v1 · Arabic PDF · Non-functional · Must')).toBeTruthy();
    expect(screen.getByText('v2 · Not there')).toBeTruthy();
    expect(screen.queryByText('Problem')).toBeNull();
  });

  it('says so when a version cannot be read, or when nothing differs', async () => {
    await compare(null, snapshot());
    expect(screen.getByText(/saved incomplete/)).toBeTruthy();
    cleanup();
    await compare(snapshot(), snapshot());
    expect(screen.getByText('The two versions are the same.')).toBeTruthy();
  });

  it('says when older versions are not listed', async () => {
    detail = { versions: [version(101, snapshot())], hasOlderVersions: true, versionLimit: 100 };
    render(<SolutionVersionsPanel briefId="b1" locale="en" />);
    expect(await screen.findByText(/Only the latest 100 versions/)).toBeTruthy();
  });
});
