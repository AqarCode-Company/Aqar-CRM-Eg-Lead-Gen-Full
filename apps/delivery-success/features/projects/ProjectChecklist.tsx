'use client';
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, LoadingState } from '@aqar/ui/primitives';
import { fetchChecklist, saveChecklistItem, type ChecklistItem } from './projectService';

/**
 * The qualification checklist of one project.
 *
 * A handover is judged against these lines, so the screen says who put each one in what state and
 * lets the reader move it: pending, met, or waived. Every change goes through the API, which writes
 * the row and its audit entry in one statement; nothing here keeps a local copy of the truth.
 */
export function ProjectChecklist({
  projectId,
  copy,
  onError,
}: {
  projectId: string;
  copy: {
    title: string;
    empty: string;
    failed: string;
    labelField: string;
    add: string;
    states: Record<string, string>;
    markMet: string;
    markWaived: string;
    markPending: string;
  };
  onError: (message: string | null) => void;
}) {
  const [items, setItems] = useState<ChecklistItem[]>([]);
  const [label, setLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchChecklist(projectId));
      onError(null);
    } catch {
      onError(copy.failed);
    } finally {
      setLoading(false);
    }
  }, [projectId, copy.failed, onError]);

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
      await saveChecklistItem({ projectId, label: label.trim() });
      setLabel('');
      await load();
    } catch {
      onError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-stack">
      <h3 className="crm-foundation-title">{copy.title}</h3>
      {loading ? (
        <LoadingState rows={2} />
      ) : items.length === 0 ? (
        <p className="crm-foundation-text">{copy.empty}</p>
      ) : (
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
