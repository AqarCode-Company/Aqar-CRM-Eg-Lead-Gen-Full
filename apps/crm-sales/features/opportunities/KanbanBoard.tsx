import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Building2, ChevronDown } from 'lucide-react';
import type { Country, Opportunity, PipelineStage, Region, Sector } from '../crm/types';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { cn } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import {
  DURATION,
  EASE_OUT,
  SPRING_LIFT,
  enterFrom,
  enterFromReduced,
  laneBody,
  shadowLayer,
  useMotionPrefs,
} from '@aqar/ui';
import { Select } from '@aqar/ui/primitives';
import { Tooltip } from '@aqar/ui';
import {
  buildBoardLanes,
  laneKeyForOpportunity,
  type BoardGrouping,
  type BoardLane,
} from './boardGrouping';

interface KanbanBoardProps {
  stages: PipelineStage[];
  opportunities: Opportunity[];
  allStages: PipelineStage[];
  grouping: BoardGrouping;
  sectors: Sector[];
  governorates: Region[];
  companyGovernorate: Map<string, string | null>;
  countries: Country[];
  companyCountry: Map<string, string | null>;
  locale: 'ar' | 'en';
  t: (path: string) => string;
  onSelectCompany: (companyId: string) => void;
  onMoveStage: (opp: Opportunity, stage: PipelineStage) => void;
  onGroupingNotice: (message: string) => void;
}

interface DragState {
  opportunityId: string;
  laneKey: string;
}

/**
 * One column width for the whole board, shared by the sticky stage header and every
 * lane row so a column sits at the same offset all the way down. On a phone it is
 * most of the viewport, which leaves the next column peeking instead of slicing one
 * in half.
 */

/**
 * The pipeline board. Without grouping it is the flat stage board; with grouping it
 * becomes swimlanes, one row per sector or priority band, each row keeping the same
 * stage columns so the columns line up down the page.
 *
 * The stage header and every lane share one scroll container, so the header cannot
 * drift away from the columns it labels: it sticks to the top of the board while the
 * lanes scroll under it, and it scrolls sideways with them.
 */
export function KanbanBoard({
  stages,
  opportunities,
  allStages,
  grouping,
  sectors,
  governorates,
  companyGovernorate,
  countries,
  companyCountry,
  locale,
  t,
  onSelectCompany,
  onMoveStage,
  onGroupingNotice,
}: KanbanBoardProps) {
  const { reduce, hoverEnabled } = useMotionPrefs();
  const lanes = useMemo(
    () =>
      buildBoardLanes(grouping, sectors, locale, t, {
        governorates,
        companyGovernorate,
        countries,
        companyCountry,
      }),
    [grouping, sectors, locale, t, governorates, companyGovernorate, countries, companyCountry],
  );

  const [drag, setDrag] = useState<DragState | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const [collapsedLanes, setCollapsedLanes] = useState<string[]>([]);

  const laneRows = useMemo(() => {
    const grouped = new Map<string, Opportunity[]>();
    for (const lane of lanes) grouped.set(lane.key, []);
    for (const opp of opportunities) {
      const key = laneKeyForOpportunity(lanes, opp);
      if (key) grouped.get(key)?.push(opp);
    }
    return grouped;
  }, [lanes, opportunities]);

  // Per-stage totals across the whole board, so the sticky header stays meaningful
  // while a lane scrolls under it.
  const stageTotals = useMemo(() => {
    const totals = new Map<string, { count: number; value: number; currency: string }>();
    for (const stage of stages) {
      const items = opportunities.filter((o) => o.stageCode === stage.code);
      totals.set(stage.code, {
        count: items.length,
        value: items.reduce((sum, o) => sum + (o.estimatedValue ?? 0), 0),
        currency: items[0]?.currency || 'EGP',
      });
    }
    return totals;
  }, [stages, opportunities]);

  const toggleLane = (laneKey: string) => {
    setCollapsedLanes((prev) =>
      prev.includes(laneKey) ? prev.filter((k) => k !== laneKey) : [...prev, laneKey],
    );
  };

  const handleDrop = (lane: BoardLane, stage: PipelineStage) => {
    setOverColumn(null);
    const current = drag;
    setDrag(null);
    if (!current) return;

    const opp = opportunities.find((o) => o.id === current.opportunityId);
    if (!opp) return;

    const laneChanged = current.laneKey !== lane.key;
    if (opp.stageCode === stage.code) {
      if (laneChanged) {
        onGroupingNotice(t('opportunities.laneDropSameStage'));
      }
      return;
    }

    onMoveStage(opp, stage);
    if (laneChanged) {
      onGroupingNotice(t('opportunities.laneDropRegrouped'));
    }
  };

  const showLaneChrome = grouping !== 'none';

  // The scroll box carries the radius itself, the way the shared table does. A rounded shell
  // with a square scroller inside it lets the sticky stage header's opaque background paint
  // over the corners, so a hard edge pokes out past the curve.
  return (
    <div
      className="max-h-[var(--dialog-max-block-tall)] min-h-[var(--kanban-min-block)] overflow-auto overscroll-contain snap-x snap-proximity [scroll-padding-inline:var(--space-3)] crm-scroll-surface"
    >
      <div className="min-w-max">
        {/* Sticky stage header: one row, the same width and gaps as every lane below. */}
        <div className="sticky top-[var(--space-0)] z-30 flex gap-[var(--space-3)] border-b border-[var(--border)] bg-[var(--canvas)] px-[var(--space-3)] py-[var(--space-2)]">
          {stages.map((stage) => {
            const total = stageTotals.get(stage.code);
            return (
              <div
                key={stage.code}
                className="crm-kanban-lane shrink-0 snap-start rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-[var(--space-3)] py-[var(--space-2)] shadow-[var(--shadow-card)]"
              >
                <div className="crm-row" data-wrap="false" data-justify="between">
                  <span
                    className="truncate text-xs font-semibold text-[var(--foreground)]"
                    title={locale === 'ar' ? stage.nameAr : stage.nameEn}
                  >
                    {locale === 'ar' ? stage.nameAr : stage.nameEn}
                  </span>
                  <span className="shrink-0 text-xs font-mono-tech tabular-nums font-semibold text-[var(--foreground)]">
                    {formatNumber(total?.count ?? 0)}
                  </span>
                </div>
                <div className="mt-[var(--space-1)] truncate text-2xs font-mono-tech tabular-nums text-[var(--accent-text)]">
                  {(total?.value ?? 0) > 0
                    ? `${formatNumber(Math.round(total?.value ?? 0))} ${total?.currency ?? 'EGP'}`
                    : '\u00a0'}
                </div>
              </div>
            );
          })}
        </div>

        {lanes.map((lane, laneIndex) => {
          const laneOpps = laneRows.get(lane.key) ?? [];
          const isCollapsed = collapsedLanes.includes(lane.key);
          const laneValue = laneOpps.reduce((sum, o) => sum + (o.estimatedValue ?? 0), 0);

          return (
            <motion.section
              key={lane.key}
              initial="hidden"
              animate="visible"
              variants={reduce ? enterFromReduced : enterFrom}
              transition={{ delay: reduce ? 0 : Math.min(laneIndex, 6) * 0.03 }}
              aria-label={showLaneChrome ? lane.label : undefined}
              className="px-[var(--space-3)] pt-[var(--space-3)]"
            >
              {showLaneChrome && (
                <div className="mb-[var(--space-2)] crm-card px-[var(--space-3)] py-[var(--space-2)]" data-surface="faint-secondary">
                  <div className="sticky start-[var(--space-0)] z-10 flex w-fit items-center gap-[var(--space-2)]">
                  <button
                    type="button"
                    onClick={() => toggleLane(lane.key)}
                    aria-expanded={!isCollapsed}
                    aria-label={
                      isCollapsed ? t('opportunities.expandLane') : t('opportunities.collapseLane')
                    }
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-input)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    <motion.span
                      animate={{ rotate: isCollapsed ? -90 : 0 }}
                      transition={{ duration: reduce ? 0 : DURATION.ui, ease: EASE_OUT }}
                      className="inline-flex"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </motion.span>
                  </button>
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {lane.label}
                  </span>
                  <span className="shrink-0 rounded-[var(--radius-input)] bg-[var(--surface-muted)] px-[var(--space-2)] py-[var(--space-1)] text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {formatNumber(laneOpps.length)}
                  </span>
                  {lane.hint && (
                    <span className="hidden truncate text-2xs text-[var(--muted-foreground)] sm:inline">
                      {lane.hint}
                    </span>
                  )}
                  {laneValue > 0 && (
                    <span className="shrink-0 text-2xs font-mono-tech tabular-nums text-[var(--accent-text)]">
                      {formatNumber(Math.round(laneValue))} {laneOpps[0]?.currency || 'EGP'}
                    </span>
                  )}
                  </div>
                </div>
              )}

              <motion.div
                initial={false}
                animate={isCollapsed ? 'closed' : 'open'}
                variants={
                  reduce
                    ? {
                        open: { height: 'auto', opacity: 1, transition: { duration: 0 } },
                        closed: { height: 0, opacity: 0, transition: { duration: 0 } },
                      }
                    : laneBody
                }
                className="overflow-hidden"
                aria-hidden={isCollapsed || undefined}
              >
                <div className="flex items-stretch gap-[var(--space-3)]">
                  {stages.map((stage) => {
                    const stageOpps = laneOpps.filter((o) => o.stageCode === stage.code);
                    const stageValueSum = stageOpps.reduce(
                      (sum, o) => sum + (o.estimatedValue ?? 0),
                      0,
                    );
                    const columnKey = `${lane.key}::${stage.code}`;
                    const isDropTarget = overColumn === columnKey;
                    const isForeignLane =
                      drag !== null && drag.laneKey !== lane.key && showLaneChrome;

                    return (
                      <div
                        key={columnKey}
                        onDragOver={(event) => {
                          event.preventDefault();
                          if (overColumn !== columnKey) setOverColumn(columnKey);
                        }}
                        onDragLeave={() => {
                          if (overColumn === columnKey) setOverColumn(null);
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          handleDrop(lane, stage);
                        }}
                              className={cn(
                          'crm-kanban-lane flex shrink-0 flex-col rounded-xl border bg-[var(--surface)] shadow-[var(--shadow-card)]',
                          'transition-colors duration-150',
                          isDropTarget
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25 bg-[var(--accent)]/5'
                            : 'border-[var(--border)]',
                          isForeignLane && !isDropTarget && 'opacity-70',
                        )}
                      >
                        {showLaneChrome && (
                          <div className="crm-row border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-2)]" data-wrap="false" data-justify="between">
                            <span className="truncate text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                              {formatNumber(stageOpps.length)}
                            </span>
                            <span className="truncate text-2xs font-mono-tech tabular-nums text-[var(--accent-text)]">
                              {stageValueSum > 0
                                ? `${formatNumber(Math.round(stageValueSum))} ${stageOpps[0]?.currency || 'EGP'}`
                                : ''}
                            </span>
                          </div>
                        )}

                        <div className="crm-stack flex-1 p-[var(--space-3)]">
                          {stageOpps.length === 0 ? (
                            <div className="py-[var(--space-6)] text-center text-2xs text-[var(--muted-foreground)]">
                              {t('common.noData')}
                            </div>
                          ) : (
                            <ColumnCards
                              opps={stageOpps}
                              render={(opp) => (
                                <OpportunityCard
                                  key={opp.id}
                                  opp={opp}
                                  stages={stages}
                                  allStages={allStages}
                                  locale={locale}
                                  t={t}
                                  reduce={reduce}
                                  hoverEnabled={hoverEnabled}
                                  dragging={drag?.opportunityId === opp.id}
                                  onSelectCompany={onSelectCompany}
                                  onMoveStage={onMoveStage}
                                  onDragStart={() =>
                                    setDrag({ opportunityId: opp.id, laneKey: lane.key })
                                  }
                                  onDragEnd={() => {
                                    setDrag(null);
                                    setOverColumn(null);
                                  }}
                                />
                              )}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </motion.section>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A column's cards, revealed as the reader scrolls.
 *
 * A pipeline of a few thousand deals would otherwise put every card of a column in
 * the DOM at once. Only the cards the reader has reached (plus a screen ahead) are
 * rendered; a sentinel at the end of the list pulls in the next page when it comes
 * into view. Cards stay real cards, so drag-and-drop and the card's own controls keep
 * working exactly as before, and the column's count and totals are computed from the
 * full list, not from what is rendered.
 */
const CARD_PAGE = 25;

function ColumnCards({
  opps,
  render,
}: {
  opps: Opportunity[];
  render: (opp: Opportunity) => React.ReactNode;
}) {
  const [shown, setShown] = useState(CARD_PAGE);
  const sentinel = useRef<HTMLDivElement | null>(null);
  const total = opps.length;

  useEffect(() => {
    setShown(CARD_PAGE);
  }, [total]);

  const observe = useCallback(
    (node: HTMLDivElement | null) => {
      sentinel.current = node;
    },
    [],
  );

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown((current) => Math.min(current + CARD_PAGE, total));
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [total, shown]);

  return (
    <>
      {opps.slice(0, shown).map(render)}
      {shown < total && (
        <div
          ref={observe}
          className="py-[var(--space-2)] text-center text-2xs text-[var(--muted-foreground)]"
        >
          {formatNumber(total - shown)}+
        </div>
      )}
    </>
  );
}

function OpportunityCard({
  opp,
  stages,
  allStages,
  locale,
  t,
  reduce,
  hoverEnabled,
  dragging,
  onSelectCompany,
  onMoveStage,
  onDragStart,
  onDragEnd,
}: {
  opp: Opportunity;
  stages: PipelineStage[];
  allStages: PipelineStage[];
  locale: 'ar' | 'en';
  t: (path: string) => string;
  reduce: boolean;
  hoverEnabled: boolean;
  dragging: boolean;
  onSelectCompany: (companyId: string) => void;
  onMoveStage: (opp: Opportunity, stage: PipelineStage) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const [active, setActive] = useState(false);

  const ownStages = allStages
    .filter((s) => s.sectorId === opp.sectorId)
    .sort((a, b) => a.position - b.position);
  const selectStages = ownStages.length > 0 ? ownStages : stages;
  const currentIndex = selectStages.findIndex((s) => s.code === opp.stageCode);
  const nextStage = currentIndex >= 0 ? selectStages[currentIndex + 1] : undefined;

  return (
    <motion.div
      draggable
      onDragStart={(event) => {
        const native = (event as unknown as React.DragEvent<HTMLDivElement>).dataTransfer;
        if (native) native.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={() => setActive(false)}
      initial="hidden"
      animate="visible"
      variants={reduce ? enterFromReduced : enterFrom}
      whileHover={hoverEnabled ? { y: -2, scale: 1.004, transition: SPRING_LIFT } : undefined}
      whileTap={reduce ? undefined : { scale: 0.995, transition: { duration: DURATION.press } }}
      className={cn(
        'group relative crm-card p-3 space-y-2',
        'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-60',
      )}
    >
      <motion.span
        aria-hidden="true"
        variants={shadowLayer}
        animate={active && hoverEnabled ? 'hover' : 'rest'}
        initial="rest"
        className="pointer-events-none absolute inset-[var(--space-0)] rounded-[var(--radius-card)] shadow-[var(--shadow-popover)]"
      />

      <div className="relative flex items-start justify-between gap-[var(--space-2)]">
        <div className="crm-stack min-w-0 flex-1">
          <ClientName companyId={opp.companyId} name={opp.companyName || opp.title} load={fetchCompanyCard} onOpen={onSelectCompany} className="text-start text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer block w-full truncate" />
            <div className="w-full truncate text-xs text-[var(--muted-foreground)]">{opp.title}{opp.sourceDeliveryProjectId && (locale === 'ar' ? ' · توسع' : ' · Expansion')}</div>
        </div>

        <motion.div
          animate={{ opacity: active ? 1 : 0, y: active ? 0 : -2 }}
          initial={false}
          transition={{ duration: reduce ? 0 : DURATION.ui, ease: EASE_OUT }}
          className={cn(
            'flex shrink-0 items-center gap-1',
            active ? 'pointer-events-auto' : 'pointer-events-none',
          )}
        >
          <Tooltip label={t('opportunities.quickOpenCompany')}>
            <button
              type="button"
              onClick={() => onSelectCompany(opp.companyId)}
              aria-label={t('opportunities.quickOpenCompany')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--accent-text)] hover:border-[var(--accent)]/50 cursor-pointer"
            >
              <Building2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </Tooltip>
          {nextStage && (
            <Tooltip label={t('opportunities.quickAdvanceStage')}>
              <button
                type="button"
                onClick={() => onMoveStage(opp, nextStage)}
                aria-label={t('opportunities.quickAdvanceStage')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--accent-text)] hover:border-[var(--accent)]/50 cursor-pointer"
              >
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </motion.div>
      </div>

      <div className="crm-row text-xs font-mono-tech tabular-nums" data-wrap="false" data-justify="between">
        <span className="truncate text-[var(--accent-text)] font-medium">
          {opp.estimatedValue !== null
            ? `${formatNumber(opp.estimatedValue)} ${opp.currency || 'EGP'}`
            : '—'}
        </span>
        {opp.probability !== null && (
          <span className="shrink-0 text-2xs text-[var(--muted-foreground)]">
            {formatNumber(opp.probability)}%
          </span>
        )}
      </div>

      <Select
        className="h-8 w-full text-2xs"
        aria-label={`${t('opportunities.stageSelect')} — ${opp.title}`}
        value={opp.stageCode}
        onChange={(event) => {
          const next = selectStages.find((s) => s.code === event.target.value);
          if (next) onMoveStage(opp, next);
        }}
      >
        {selectStages.map((s) => (
          <option key={s.id} value={s.code}>
            {locale === 'ar' ? s.nameAr : s.nameEn}
          </option>
        ))}
      </Select>
    </motion.div>
  );
}
