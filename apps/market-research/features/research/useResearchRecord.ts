import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { getProject, type ResearchRecord } from './researchService';

/** One project with everything under it, and a re-read that keeps what is on screen until it lands. */
export function useResearchRecord(id: string) {
  const [record, setRecord] = useState<ResearchRecord | null>(null);
  const [error, setError] = useState<unknown>(null);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  const load = useCallback(async () => {
    const request = guard.begin();
    try {
      const next = await getProject(id);
      if (!guard.isCurrent(request)) return;
      setRecord(next);
      setError(null);
    } catch (err) {
      if (guard.isCurrent(request)) setError(err);
    }
  }, [id, guard]);

  useEffect(() => {
    setRecord(null);
    setError(null);
    void load();
  }, [load]);

  return { record, error, load };
}
