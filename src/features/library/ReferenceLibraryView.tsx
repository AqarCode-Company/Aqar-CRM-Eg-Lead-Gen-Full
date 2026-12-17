import { useMemo, useState } from 'react';
import { BookOpen, FileText, Search } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  SegmentedControl,
} from '../../components/ui/Primitives';
import { LIBRARY_META, LIBRARY_SECTIONS, type LibraryEntry } from './libraryData';

/**
 * The reference library: the delivery kit, readable inside the app.
 *
 * One screen for every section — tiers, addons, stacks, disciplines, gates, builders, contracts,
 * competitors, docs — because they all reduce to a title, a summary and labelled fields. The search
 * box covers all of them at once, so a question like "what does the dashboard tier include" is one
 * word away rather than a section hunt.
 */
export function ReferenceLibraryView() {
  const { t } = useI18n();
  const [sectionId, setSectionId] = useState(LIBRARY_SECTIONS[0]?.id ?? 'tiers');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const section = LIBRARY_SECTIONS.find((item) => item.id === sectionId) ?? LIBRARY_SECTIONS[0];

  const searching = query.trim().length > 1;
  const results = useMemo(() => {
    if (!searching) return section?.entries ?? [];
    const needle = query.trim().toLowerCase();
    return LIBRARY_SECTIONS.flatMap((item) =>
      item.entries.filter((entry) => entry.search.includes(needle)),
    ).slice(0, 60);
  }, [query, section, searching]);

  const selected: LibraryEntry | null =
    results.find((entry) => entry.id === selectedId) ?? results[0] ?? null;

  return (
    <div className="crm-page-stack">
      <div className="crm-page-header">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('library.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">{t('library.subtitle')}</p>
        </div>
        <div className="text-end text-[11px] text-[var(--muted-foreground)]">
          <div>
            {t('library.version')}: <span className="font-mono-tech">{LIBRARY_META.schemaVersion || '—'}</span>
          </div>
          <div>
            {t('library.entries')}: <span className="tabular-nums">{LIBRARY_META.totalEntries}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Nine sections do not fit a phone; the strip scrolls on its own, as docs/spacing.md asks. */}
        <div className="max-w-full overflow-x-auto">
        <SegmentedControl
          value={sectionId}
          onChange={(next) => {
            setSectionId(next);
            setSelectedId(null);
          }}
          options={LIBRARY_SECTIONS.map((item) => ({
            value: item.id,
            label: `${t(item.titleKey)} (${item.entries.length})`,
          }))}
        />
        </div>
        <div className="w-full max-w-xs">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('library.searchPlaceholder')}
            aria-label={t('library.search')}
          />
        </div>
      </div>

      {searching && (
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('library.searchResults')} {results.length}
        </p>
      )}

      {results.length === 0 ? (
        <EmptyState icon={Search} title={t('library.noResults')} description={t('library.noResultsDesc')} />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[var(--accent)]" />
                {t('library.index')}
              </CardTitle>
              <CardDescription>
                {t('library.indexDesc')} {results.length}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="max-h-[540px] space-y-1 overflow-y-auto pe-1">
                {results.map((entry) => {
                  const active = selected?.id === entry.id;
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(entry.id)}
                        aria-current={active ? 'true' : undefined}
                        className={`flex w-full items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-start transition-colors ${
                          active
                            ? 'border-[var(--accent)]/50 bg-[var(--surface-muted)]'
                            : 'border-transparent hover:bg-[var(--surface-secondary)]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium text-[var(--foreground)]">
                            {entry.title}
                          </span>
                          {entry.subtitle && (
                            <span className="block truncate text-[11px] text-[var(--muted-foreground)]">
                              {entry.subtitle}
                            </span>
                          )}
                        </span>
                        {entry.badge && (
                          <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]">
                            {entry.badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          {selected && (
            <Card>
              <CardHeader>
                <CardTitle>{selected.title}</CardTitle>
                <CardDescription>{t('library.detail')}</CardDescription>
              </CardHeader>
              <CardContent className="crm-panel">
                {selected.fields.length === 0 ? (
                  <p className="text-xs text-[var(--muted-foreground)]">{t('library.noFields')}</p>
                ) : (
                  <div className="space-y-3">
                    {selected.fields.map((field, index) => (
                      <div key={`${field.label}-${index}`}>
                        <div className="text-[11px] font-medium text-[var(--muted-foreground)]">{field.label}</div>
                        {'value' in field ? (
                          <p className="mt-0.5 text-xs leading-6 text-[var(--foreground)]">{field.value}</p>
                        ) : (
                          <ul className="mt-1 space-y-1">
                            {field.items.map((item, itemIndex) => (
                              <li
                                key={`${item}-${itemIndex}`}
                                className="flex gap-2 text-xs leading-6 text-[var(--foreground)]"
                              >
                                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                                <span className="min-w-0 break-words">{item}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {selected.path && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                    <FileText className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
                    <span className="text-[11px] text-[var(--muted-foreground)]">{t('library.sourcePath')}</span>
                    <code
                      dir="ltr"
                      className="min-w-0 flex-1 truncate rounded-md border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-1 font-mono-tech text-[11px] text-[var(--muted-foreground)]"
                    >
                      {selected.path}
                    </code>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        void navigator.clipboard.writeText(selected.path ?? '').catch(() => undefined);
                      }}
                    >
                      {t('library.copyPath')}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
