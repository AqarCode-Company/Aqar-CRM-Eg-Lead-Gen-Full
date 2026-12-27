'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WebsiteLink } from '@aqar/ui';
import { useI18n } from '@aqar/i18n';
import { formatDateOnly, formatNumber } from '@aqar/ui/formatting';
import { useToast } from '@aqar/ui/toast';
import { RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import { Button, LoadingState } from '@aqar/ui/primitives';
import { researchCopy, researchError } from './researchCopy';
import { decideWebResults, getWebResults, runWebSearch, type WebSearchState } from './researchService';

/** The results written out before "show more": a run can bring two dozen. */
const SHOWN = 8;

/**
 * What the web says about the market and place of a study, waiting for a person.
 *
 * A study that was never searched is searched the first time it is opened, because choosing its market
 * is the request. After that a search runs only when it is asked for. A result is not a source until
 * someone keeps it.
 */
export function WebSearchCard({ market, place, editable }: { market: string; place: string; editable: boolean }) {
  const { locale } = useI18n();
  const copy = researchCopy(locale);
  const { showToast } = useToast();
  const [state, setState] = useState<WebSearchState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [searching, setSearching] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [shown, setShown] = useState(SHOWN);
  /** The choice on screen, so an answer that arrives after it changed is dropped. */
  const choice = `${market}|${place}`;
  const current = useRef('');
  const asked = useRef('');

  const load = useCallback(async () => {
    try {
      const next = await getWebResults({ market, place });
      if (current.current !== choice) return null;
      setState(next);
      setFailure(null);
      return next;
    } catch (err) {
      if (current.current === choice) setFailure(err);
      return null;
    }
  }, [market, place, choice]);

  const search = useCallback(async () => {
    setSearching(true);
    let refused: unknown = null;
    try {
      await runWebSearch({ market, place });
    } catch (err) {
      refused = err;
    }
    // A refusal can mean another tab searched, so what is stored is read either way.
    await load();
    if (current.current !== choice) return;
    if (refused) setFailure(refused);
    setSearching(false);
  }, [market, place, choice, load]);

  useEffect(() => {
    current.current = choice;
    setState(null);
    setFailure(null);
    setSearching(false);
    setShown(SHOWN);
    void load().then((next) => {
      if (!next || !editable || !next.configured || next.lastRunAt || !next.runsLeft || asked.current === choice) return;
      asked.current = choice;
      void search();
    });
    return () => {
      current.current = '';
    };
  }, [choice, editable, load, search]);

  const decide = async (ids: string[], decision: 'keep' | 'drop', key: string) => {
    setDeciding(key);
    try {
      await decideWebResults(ids, decision);
      setState((held) => held && { ...held, results: held.results.filter(({ id }) => !ids.includes(id)) });
      showToast(decision === 'keep' ? copy.web.kept : copy.web.dropped, 'success');
    } catch (err) {
      showToast(researchError(err, locale), 'error');
      await load();
    } finally {
      setDeciding(null);
    }
  };

  if (!state) {
    return (
      <SectionCard title={copy.web.title}>
        {failure ? (
          <div className="crm-row" data-justify="between">
            <p className="text-sm text-[var(--muted-foreground)]">{copy.web.failed}</p>
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              {copy.retry}
            </Button>
          </div>
        ) : (
          <LoadingState rows={2} />
        )}
      </SectionCard>
    );
  }

  const { configured, runsLeft, lastRunAt, results } = state;
  const visible = results.slice(0, shown);
  const note = searching
    ? copy.web.searching
    : failure
      ? researchError(failure, locale)
      : !configured
        ? copy.web.noKey
        : !results.length
          ? lastRunAt ? copy.web.nothingNew : copy.web.notYet
          : null;

  return (
    <SectionCard
      title={copy.web.title}
      description={lastRunAt ? copy.web.hint(formatDateOnly(new Date(lastRunAt), locale)) : copy.web.hintFirst}
      actions={
        configured && editable && (
          <Button size="sm" variant="secondary" loading={searching} disabled={!runsLeft || deciding !== null} onClick={() => void search()}>
            {lastRunAt ? copy.web.again : copy.web.run}
          </Button>
        )
      }
    >
      <p role="status" className="text-sm text-[var(--muted-foreground)]" hidden={!note}>
        {note}
      </p>
      {results.length > 0 && (
        <>
          <RecordList label={copy.web.title}>
            {visible.map((result) => (
              <RecordItem
                key={result.id}
                title={<WebsiteLink url={result.url} label={result.title} />}
                detail={
                  <>
                    <p>
                      {copy.web.kinds[result.kind] ?? result.kind}
                      {result.publishedAt && ` · ${copy.web.published} ${formatDateOnly(new Date(result.publishedAt), locale)}`}
                    </p>
                    {result.extract && <p dir="auto" className="line-clamp-2">{result.extract}</p>}
                  </>
                }
                actions={
                  editable && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={`${copy.web.keep}: ${result.title}`}
                        loading={deciding === `keep-${result.id}`}
                        disabled={deciding !== null || searching}
                        onClick={() => void decide([result.id], 'keep', `keep-${result.id}`)}
                      >
                        {copy.web.keep}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${copy.web.drop}: ${result.title}`}
                        loading={deciding === `drop-${result.id}`}
                        disabled={deciding !== null || searching}
                        onClick={() => void decide([result.id], 'drop', `drop-${result.id}`)}
                      >
                        {copy.web.drop}
                      </Button>
                    </>
                  )
                }
              />
            ))}
          </RecordList>
          <div className="crm-row">
            {results.length > shown && (
              <Button size="sm" variant="secondary" onClick={() => setShown((count) => count + SHOWN)}>
                {copy.showMore}
              </Button>
            )}
            {editable && visible.length > 1 && (
              <Button
                size="sm"
                variant="ghost"
                loading={deciding === 'all'}
                disabled={deciding !== null || searching}
                onClick={() => void decide(visible.map(({ id }) => id), 'drop', 'all')}
              >
                {copy.web.dropShown(formatNumber(visible.length))}
              </Button>
            )}
          </div>
        </>
      )}
    </SectionCard>
  );
}
