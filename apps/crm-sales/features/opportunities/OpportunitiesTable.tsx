import type { Opportunity, PipelineStage } from '../crm/types';
import { formatDateOnly, formatNumber } from '@aqar/ui/formatting';
import { cn } from '@aqar/shared-utils';
import { SortableTableHead, type SortDir } from '@aqar/ui/data-workspace';
import { Table } from '@aqar/ui/controls';
import { Select, StatusText } from '@aqar/ui/primitives';
import { Tooltip } from '@aqar/ui';

export type OppSortField =
  | 'updatedAt'
  | 'estimatedValue'
  | 'probability'
  | 'companyName'
  | 'stage';

interface OpportunitiesTableProps {
  rows: Opportunity[];
  /** Stages shown when an opportunity's own sector has none. */
  stages: PipelineStage[];
  allStages: PipelineStage[];
  locale: 'ar' | 'en';
  t: (path: string) => string;
  sortBy: OppSortField;
  sortDir: SortDir;
  onSort: (field: OppSortField) => void;
  onSelectCompany: (companyId: string) => void;
  onMoveStage: (opp: Opportunity, stage: PipelineStage) => void;
}

function statusTone(status: Opportunity['status']): 'success' | 'error' | 'warning' | 'info' {
  if (status === 'won') return 'success';
  if (status === 'lost') return 'error';
  if (status === 'deferred') return 'warning';
  return 'info';
}

/**
 * The grid view of the pipeline.
 *
 * Wide screens get a real grid: fixed column widths so the columns line up from the
 * header down, a header that stays put while the rows scroll under it, the company
 * column pinned to the inline start while the rest scrolls sideways, and one line per
 * cell with the full value in its title. Narrow screens get stacked rows instead of
 * eight columns squeezed into 390px.
 */
export function OpportunitiesTable({
  rows,
  stages,
  allStages,
  locale,
  t,
  sortBy,
  sortDir,
  onSort,
  onSelectCompany,
  onMoveStage,
}: OpportunitiesTableProps) {
  const resolveStage = (opp: Opportunity, code: string): PipelineStage | undefined =>
    allStages.find((s) => s.sectorId === opp.sectorId && s.code === code) ??
    allStages.find((s) => s.code === code);

  const stagesFor = (opp: Opportunity): PipelineStage[] => {
    const own = allStages
      .filter((s) => s.sectorId === opp.sectorId)
      .sort((a, b) => a.position - b.position);
    return own.length > 0 ? own : stages;
  };

  const stageLabel = (opp: Opportunity) => {
    const st = resolveStage(opp, opp.stageCode);
    if (!st) return opp.stageCode;
    return locale === 'ar' ? st.nameAr : st.nameEn;
  };

  const valueLabel = (opp: Opportunity) =>
    opp.estimatedValue !== null
      ? `${formatNumber(opp.estimatedValue)} ${opp.currency || ''}`.trim()
      : '—';

  return (
    <div className="crm-card crm-table-workspace">
      {/* Wide screens: the grid. */}
      <Table
        className="table-fixed border-separate border-spacing-0 text-xs"
        scroll="tall" containerClassName="hidden lg:block"
      >
          <colgroup>
            <col className="crm-col-medium" />
            <col className="crm-col-medium" />
            <col className="crm-col-narrow" />
            <col className="crm-col-narrow" />
            <col className="crm-col-narrow" />
            <col className="crm-col-narrow" />
            <col className="crm-col-narrow" />
            <col className="crm-col-medium" />
          </colgroup>
          <thead>
            <tr className="text-[var(--muted-foreground)]">
              <SortableTableHead
                label={locale === 'ar' ? 'الشركة' : 'Company'}
                active={sortBy === 'companyName'}
                dir={sortDir}
                onSort={() => onSort('companyName')}
                className="sticky top-[var(--space-0)] start-[var(--space-0)] z-30 border-b border-[var(--border)] bg-[var(--surface-secondary)]"
              />
              <th scope="col" className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-[var(--space-3)] py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                {t('opportunities.opportunityTitle')}
              </th>
              <SortableTableHead
                label={t('opportunities.stage')}
                active={sortBy === 'stage'}
                dir={sortDir}
                onSort={() => onSort('stage')}
                className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)]"
              />
              <th scope="col" className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-[var(--space-3)] py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                {t('opportunities.status')}
              </th>
              <SortableTableHead
                label={t('opportunities.shortProbability')}
                title={t('opportunities.probability')}
                active={sortBy === 'probability'}
                dir={sortDir}
                onSort={() => onSort('probability')}
                align="end"
                className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)]"
              />
              <SortableTableHead
                label={t('opportunities.shortValue')}
                title={t('opportunities.estimatedValue')}
                active={sortBy === 'estimatedValue'}
                dir={sortDir}
                onSort={() => onSort('estimatedValue')}
                align="end"
                className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)]"
              />
              <SortableTableHead
                label={t('common.updatedAt')}
                active={sortBy === 'updatedAt'}
                dir={sortDir}
                onSort={() => onSort('updatedAt')}
                className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)]"
              />
              <th scope="col" className="sticky top-[var(--space-0)] z-20 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-[var(--space-3)] py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                {t('opportunities.moveStage')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((opp) => (
              <tr key={opp.id} className="group">
                <td className="sticky start-[var(--space-0)] z-10 border-b border-[var(--border)] bg-[var(--surface)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 items-center">
                    <button
                      type="button"
                      onClick={() => onSelectCompany(opp.companyId)}
                      className="w-full truncate text-start font-medium text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      {opp.companyName}
                    </button>
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 w-full items-center truncate text-[var(--muted-foreground)]">
                    {opp.title}
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 w-full items-center truncate whitespace-nowrap">
                    {stageLabel(opp)}
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 items-center">
                    <StatusText tone={statusTone(opp.status)}>
                      {t(`opportunities.statuses.${opp.status}`)}
                    </StatusText>
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 items-center justify-end font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {opp.probability !== null ? `${formatNumber(opp.probability)}%` : '—'}
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 w-full items-center justify-end truncate font-mono-tech tabular-nums">
                    {valueLabel(opp)}
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 items-center whitespace-nowrap font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                    {formatDateOnly(opp.updatedAt, locale)}
                  </div>
                </td>
                <td className="border-b border-[var(--border)] px-[var(--space-3)] py-[var(--space-0)] align-middle group-hover:bg-[var(--surface-muted)]">
                  <div className="flex h-11 items-center">
                    <Select
                      className="h-8 w-full text-xs"
                      value={opp.stageCode}
                      onChange={(e) => {
                        const next = stagesFor(opp).find((s) => s.code === e.target.value);
                        if (next) onMoveStage(opp, next);
                      }}
                    >
                      {stagesFor(opp).map((s) => (
                        <option key={s.id} value={s.code}>
                          {locale === 'ar' ? s.nameAr : s.nameEn}
                        </option>
                      ))}
                    </Select>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
      </Table>

      {/* Narrow screens: one stacked row per opportunity, no sideways scrolling. */}
      <ul className="divide-y divide-[var(--border)] lg:hidden">
        {rows.map((opp) => (
          <li key={opp.id} className="crm-stack p-[var(--space-3)]">
            <div className="flex items-start justify-between gap-[var(--space-2)]">
              <button
                type="button"
                onClick={() => onSelectCompany(opp.companyId)}
                className="min-w-0 flex-1 text-start cursor-pointer"
              >
                <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                  {opp.companyName}
                </div>
                <div className="truncate text-2xs text-[var(--muted-foreground)]">
                  {opp.title}
                </div>
              </button>
              <StatusText tone={statusTone(opp.status)}>
                {t(`opportunities.statuses.${opp.status}`)}
              </StatusText>
            </div>

            <div className="crm-row text-2xs" data-wrap="false" data-justify="between">
              <span className="truncate text-[var(--muted-foreground)]">{stageLabel(opp)}</span>
              <span className="shrink-0 font-mono-tech tabular-nums text-[var(--accent-text)]">
                {valueLabel(opp)}
              </span>
            </div>

            <div className="crm-row" data-wrap="false">
              <Select
                className="h-8 min-w-0 flex-1 text-xs"
                value={opp.stageCode}
                onChange={(e) => {
                  const next = stagesFor(opp).find((s) => s.code === e.target.value);
                  if (next) onMoveStage(opp, next);
                }}
                aria-label={t('opportunities.moveStage')}
              >
                {stagesFor(opp).map((s) => (
                  <option key={s.id} value={s.code}>
                    {locale === 'ar' ? s.nameAr : s.nameEn}
                  </option>
                ))}
              </Select>
              <span
                className={cn(
                  'shrink-0 whitespace-nowrap font-mono-tech text-2xs tabular-nums',
                  'text-[var(--muted-foreground)]',
                )}
              >
                {formatDateOnly(opp.updatedAt, locale)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
