'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, LoadingState } from '@aqar/ui/primitives';
import {
  fetchChecklist,
  saveChecklistItem,
  startOnboarding,
  type ChecklistItem,
  type ChecklistKind,
} from './projectService';

/**
 * One checklist of one project: the criteria a handover is judged against, or the steps that bring
 * the client on board.
 *
 * Both are judged by their lines, so the screen says who put each one in what state and
 * lets the reader move it: pending, met, or waived. Every change goes through the API, which writes
 * the row and its audit entry in one statement; nothing here keeps a local copy of the truth.
 */
export function ProjectChecklist({
  projectId,
  kind,
  copy,
  starter,
  onError,
}: {
  projectId: string;
  kind: ChecklistKind;
  copy: {
    title: string;
    empty: string;
    progress: (settled: number, total: number) => string;
    failed: string;
    labelField: string;
    add: string;
    states: Record<string, string>;
    markMet: string;
    markWaived: string;
    markPending: string;
  };
  /** The usual steps, offered while the list is empty. */
  starter?: { label: string; steps: readonly string[] };
  onError: (message: string | null) => void;
}) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [label, setLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchChecklist(projectId, kind));
      onError(null);
    } catch {
      onError(copy.failed);
    } finally {
      setLoading(false);
    }
  }, [projectId, kind, copy.failed, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const move = async (item: ChecklistItem, state: string) => {
    setBusy(true);
    try {
      await saveChecklistItem({ projectId, id: item.id, state });
      await load();
    } catch {
      onError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!label.trim()) return;
    setBusy(true);
    try {
      await saveChecklistItem({ projectId, kind, label: label.trim() });
      setLabel('');
      await load();
    } catch {
      onError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    if (!starter) return;
    setBusy(true);
    try {
      await startOnboarding(projectId, starter.steps);
      await load();
    } catch {
      // Someone else may have started it: show what is stored before saying this start failed.
      await load();
      onError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  // A waived line is settled: nobody is waiting on it.
  const settled = items.filter((item) => item.state !== 'pending').length;

  return (
    <div className="crm-stack">
      <h3 className="crm-foundation-title">{copy.title}</h3>
      {loading ? (
        <LoadingState rows={2} />
      ) : items.length === 0 ? (
        <div className="crm-stack">
          <p className="crm-foundation-text">{copy.empty}</p>
          {starter && (
            <div className="crm-row">
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => void start()}>
                {starter.label}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="crm-foundation-text">{copy.progress(settled, items.length)}</p>
          <ul className="crm-stack">
            {items.map((item) => (
              <li className="crm-row" key={item.id} data-justify="between">
                <span className="crm-foundation-text" dir="auto">
                  {item.label}
                  <span className="crm-foundation-text"> · {copy.states[item.state] ?? item.state}</span>
                </span>
                <span className="crm-row">
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => void move(item, 'met')}>
                    {copy.markMet}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => void move(item, 'waived')}>
                    {copy.markWaived}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => void move(item, 'pending')}>
                    {copy.markPending}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="crm-row">
        <Input
          aria-label={copy.labelField}
          placeholder={copy.labelField}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <Button size="sm" disabled={busy || !label.trim()} onClick={() => void add()}>
          {copy.add}
        </Button>
      </div>
    </div>
  );
}
