import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Building2, ChevronDown } from 'lucide-react';
import type { Opportunity, PipelineStage, Sector } from '../../types/crm';
import { cn } from '../../lib/cn';
import { formatNumber } from '../../lib/formatting';
import {
  DURATION,
  EASE_IN_OUT,
  EASE_OUT,
  SPRING_LIFT,
  enterFrom,
  enterFromReduced,
  laneBody,
  shadowLayer,
  useMotionPrefs,
} from '../../lib/motion';
import { Select } from '../../components/ui/Primitives';
import { Tooltip } from '../../components/ui/Tooltip';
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
 * The pipeline board. Without grouping it is the flat stage board; with grouping it
 * becomes swimlanes, one row per sector or priority band, each row keeping the same
 * stage columns so the columns line up down the page.
 */
export function KanbanBoard({
  stages,
  opportunities,
  allStages,
  grouping,
  sectors,
  locale,
  t,
  onSelectCompany,
  onMoveStage,
  onGroupingNotice,
}: KanbanBoardProps) {
  const { reduce, hoverEnabled } = useMotionPrefs();
  const lanes = useMemo(
    () => buildBoardLanes(grouping, sectors, locale, t),
    [grouping, sectors, locale, t],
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

  const boardClass = 'min-w-max space-y-4';

  return (
    <div className="overflow-x-auto pb-3">
      <div className={boardClass}>
        {lanes.map((lane, laneIndex) => {
          const laneOpps = laneRows.get(lane.key) ?? [];
          const isCollapsed = collapsedLanes.includes(lane.key);
          const laneValue = laneOpps.reduce((sum, o) => sum + (o.estimatedValue ?? 0), 0);
          const showLaneChrome = grouping !== 'none';

          return (
            <motion.section
              key={lane.key}
              initial="hidden"
              animate="visible"
              variants={reduce ? enterFromReduced : enterFrom}
              transition={{ delay: reduce ? 0 : Math.min(laneIndex, 6) * 0.03 }}
              aria-label={showLaneChrome ? lane.label : undefined}
              className="space-y-2"
            >
              {showLaneChrome && (
                <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)]/55 px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => toggleLane(lane.key)}
                    aria-expanded={!isCollapsed}
                    aria-label={
                      isCollapsed ? t('opportunities.expandLane') : t('opportunities.collapseLane')
                    }
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    <motion.span
                      animate={{ rotate: isCollapsed ? -90 : 0 }}
                      transition={{ duration: reduce ? 0 : DURATION.ui, ease: EASE_OUT }}
                      className="inline-flex"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </motion.span>
                  </button>
                  <span className="text-xs font-semibold text-[var(--foreground)]">{lane.label}</span>
                  <span className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {formatNumber(laneOpps.length)}
                  </span>
                  {lane.hint && (
                    <span className="text-[11px] text-[var(--muted-foreground)]">{lane.hint}</span>
                  )}
                  {laneValue > 0 && (
                    <span className="ms-auto text-[11px] font-mono-tech tabular-nums text-[var(--accent)]">
                      {formatNumber(Math.round(laneValue))} {laneOpps[0]?.currency || 'EGP'}
                    </span>
                  )}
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
                <div className="flex items-start gap-3">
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
                          'w-76 shrink-0 rounded-xl border bg-[var(--surface)] shadow-[var(--shadow-card)] flex flex-col max-h-[72vh]',
                          'transition-colors duration-150',
                          isDropTarget
                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25 bg-[var(--accent)]/5'
                            : 'border-[var(--border)]',
                          isForeignLane && !isDropTarget && 'opacity-70',
                        )}
                      >
                        <div className="border-b border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                              {locale === 'ar' ? stage.nameAr : stage.nameEn}
                            </span>
                            <span className="text-xs font-mono-tech tabular-nums font-semibold text-[var(--foreground)] shrink-0">
                              {formatNumber(stageOpps.length)}
                            </span>
                          </div>
                          {stageValueSum > 0 && (
                            <div className="text-[11px] font-mono-tech tabular-nums text-[var(--accent)]">
                              {formatNumber(Math.round(stageValueSum))}{' '}
                              {stageOpps[0]?.currency || 'EGP'}
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                          {stageOpps.length === 0 ? (
                            <div className="py-8 text-center text-[11px] text-[var(--muted-foreground)]">
                              {t('common.noData')}
                            </div>
                          ) : (
                            stageOpps.map((opp) => (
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
                                onDragStart={() => setDrag({ opportunityId: opp.id, laneKey: lane.key })}
                                onDragEnd={() => {
                                  setDrag(null);
                                  setOverColumn(null);
                                }}
                              />
                            ))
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
        'group relative rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3 space-y-2',
        'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-60',
      )}
    >
      <motion.span
        aria-hidden="true"
        variants={shadowLayer}
        animate={active && hoverEnabled ? 'hover' : 'rest'}
        initial="rest"
        className="pointer-events-none absolute inset-0 rounded-lg shadow-[var(--shadow-popover)]"
      />

      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-2">
          <button
            type="button"
            onClick={() => onSelectCompany(opp.companyId)}
            className="text-start text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer block truncate w-full"
          >
            {opp.companyName}
          </button>
          <div className="text-xs text-[var(--muted-foreground)] truncate">{opp.title}</div>
        </div>

        <motion.div
          animate={{ opacity: active ? 1 : 0, y: active ? 0 : -2 }}
          initial={false}
          transition={{ duration: reduce ? 0 : DURATION.ui, ease: EASE_OUT }}
          className={cn(
            'flex items-center gap-1 shrink-0',
            active ? 'pointer-events-auto' : 'pointer-events-none',
          )}
        >
          <Tooltip label={t('opportunities.quickOpenCompany')}>
            <button
              type="button"
              onClick={() => onSelectCompany(opp.companyId)}
              aria-label={t('opportunities.quickOpenCompany')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 cursor-pointer"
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
                className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--accent)] hover:border-[var(--accent)]/50 cursor-pointer"
              >
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </Tooltip>
          )}
        </motion.div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs font-mono-tech tabular-nums">
        <span className="text-[var(--accent)] font-medium">
          {opp.estimatedValue !== null
            ? `${formatNumber(opp.estimatedValue)} ${opp.currency || 'EGP'}`
            : '—'}
        </span>
        {opp.probability !== null && (
          <span className="text-[11px] text-[var(--muted-foreground)]">
            {formatNumber(opp.probability)}%
          </span>
        )}
      </div>

      <Select
        className="h-8 text-[11px]"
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
