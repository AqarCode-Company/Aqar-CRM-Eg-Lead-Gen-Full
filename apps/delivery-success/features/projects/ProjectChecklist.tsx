'use client';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@aqar/ui/layout';
import { Button, Input, StatusText } from '@aqar/ui/primitives';
import { DataCard, RecordItem, RecordList } from '@aqar/ui/workspace';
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
}) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [label, setLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchChecklist(projectId, kind));
      setError(null);
    } catch {
      setError(copy.failed);
    } finally {
      setLoading(false);
    }
  }, [projectId, kind, copy.failed]);

  useEffect(() => {
    void load();
  }, [load]);

  const move = async (item: ChecklistItem, state: string) => {
    setBusy(true);
    try {
      await saveChecklistItem({ projectId, id: item.id, state });
      await load();
    } catch {
      setError(copy.failed);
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
      setError(copy.failed);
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
      setError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  // A waived line is settled: nobody is waiting on it.
  const settled = items.filter((item) => item.state !== 'pending').length;

  const moves = [
    ['met', copy.markMet],
    ['waived', copy.markWaived],
    ['pending', copy.markPending],
  ] as const;

  return (
    <DataCard
      title={copy.title}
      description={items.length > 0 ? copy.progress(settled, items.length) : undefined}
      loading={loading && items.length === 0}
      loadingRows={2}
      empty={
        items.length === 0 ? (
          <div className="crm-stack" data-space="loose">
            <p className="crm-card-heading-note">{copy.empty}</p>
            {starter && (
              <div className="crm-row">
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void start()}>
                  {starter.label}
                </Button>
              </div>
            )}
          </div>
        ) : null
      }
      footer={
        <div className="crm-stack">
          {error && <Alert tone="error">{error}</Alert>}
          <div className="crm-row" data-wrap="false">
            <Input
              aria-label={copy.labelField}
              placeholder={copy.labelField}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
            <Button size="sm" variant="secondary" disabled={busy || !label.trim()} onClick={() => void add()}>
              {copy.add}
            </Button>
          </div>
        </div>
      }
    >
      <RecordList label={copy.title}>
        {items.map((item) => (
          <RecordItem
            key={item.id}
            title={<span dir="auto">{item.label}</span>}
            detail={
              <StatusText tone={item.state === 'met' ? 'success' : 'neutral'}>{copy.states[item.state] ?? item.state}</StatusText>
            }
            actions={moves
              .filter(([state]) => state !== item.state)
              .map(([state, words]) => (
                <Button key={state} variant="ghost" size="sm" disabled={busy} onClick={() => void move(item, state)}>
                  {words}
                </Button>
              ))}
          />
        ))}
      </RecordList>
    </DataCard>
  );
}
