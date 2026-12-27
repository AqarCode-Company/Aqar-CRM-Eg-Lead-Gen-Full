'use client';
import { useEffect, useMemo, useState } from 'react';
import { Library } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { bareDomain, createRequestSequenceGuard, formatAppError } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { useToast } from '@aqar/ui/toast';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SearchInput,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { WebsiteLink } from '@aqar/ui';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { RECORD_TYPE_LABELS, SOURCE_TYPE_LABELS, listCitableRecords, type CitableRecord } from './evidenceRecords';
import {
  citeEvidence,
  fetchEvidenceLibrary,
  saveEvidenceSource,
  withdrawCitation,
  type EvidenceLibrary,
  type EvidenceSource,
} from './evidenceService';

/**
 * The evidence library.
 *
 * Every row here is a real `crm.evidence_sources` row and every citation a real
 * `crm.competitor_evidence_links` row; nothing is counted, scored or inferred. The screen exists
 * because the sources were only visible inside the insights and overview screens, which answer
 * "what does the evidence imply" and never "what evidence do we hold".
 *
 * The one number worth reading twice is the uncited count: a source nobody cites is provenance that
 * cannot be traced to a claim, and the library is where that gap is visible.
 */
interface CopyStrings {
  title: string;
  subtitle: string;
  add: string;
  search: string;
  allTypes: string;
  allSources: string;
  sources: string;
  citations: string;
  uncited: string;
  uncitedNote: string;
  emptyTitle: string;
  emptyBody: string;
  noMatchTitle: string;
  noMatchBody: string;
  resetFilters: string;
  source: string;
  publisher: string;
  kind: string;
  cited: string;
  actions: string;
  cite: string;
  open: string;
  withdraw: string;
  withdrawTitle: string;
  withdrawBody: string;
  unsupported: string;
  capability: string;
  url: string;
  titleField: string;
  publisherField: string;
  sourceType: string;
  notes: string;
  fetchedAt: string;
  recordType: string;
  record: string;
  chooseRecord: string;
  loadingRecords: string;
  noRecords: string;
  recordsFailed: string;
  showMore: string;
  save: string;
  saved: string;
  citedToast: string;
  alreadyCited: string;
  withdrawn: string;
  cancel: string;
  close: string;
}

const COPY: Record<'en' | 'ar', CopyStrings> = {
  en: {
    title: 'Evidence library',
    subtitle: 'Every source this workspace holds, and the record each one supports.',
    add: 'Record a source',
    search: 'Search url, title or publisher',
    allTypes: 'Every record type',
    allSources: 'Every source type',
    sources: 'Sources',
    citations: 'Citations',
    uncited: 'Uncited sources',
    uncitedNote: 'A source nobody cites supports no claim yet.',
    emptyTitle: 'No evidence recorded yet',
    emptyBody: 'Record the first source, then cite it against a competitor, a need, a pain or a finding.',
    noMatchTitle: 'No source matches these filters',
    noMatchBody: 'Clear the search and the filters to see every source.',
    resetFilters: 'Reset filters',
    source: 'Source',
    publisher: 'Publisher',
    kind: 'Type',
    cited: 'Cited',
    actions: 'Actions',
    cite: 'Cite',
    open: 'Open',
    withdraw: 'Withdraw',
    withdrawTitle: 'Withdraw this citation?',
    withdrawBody: 'The source and the record both stay. Only the claim that this page supports it is removed.',
    unsupported: 'No record is cited from this source yet.',
    capability: 'Capability',
    url: 'Url',
    titleField: 'Title',
    publisherField: 'Publisher',
    sourceType: 'Source type',
    notes: 'Notes',
    fetchedAt: 'Fetched at',
    recordType: 'Record type',
    record: 'Record',
    chooseRecord: 'Choose the record',
    loadingRecords: 'Loading records',
    noRecords: 'This workspace has no record of this type yet.',
    recordsFailed: 'The records could not be loaded. Choose the type again.',
    showMore: 'Show more',
    save: 'Save',
    saved: 'Source saved.',
    citedToast: 'Citation recorded.',
    alreadyCited: 'That citation already exists.',
    withdrawn: 'Citation withdrawn.',
    cancel: 'Cancel',
    close: 'Close',
  },
  ar: {
    title: 'مكتبة الأدلة',
    subtitle: 'كل مصدر في مساحة العمل، والسجل اللي بيدعمه.',
    add: 'سجّل مصدر',
    search: 'ابحث في الرابط أو العنوان أو الناشر',
    allTypes: 'كل أنواع السجلات',
    allSources: 'كل أنواع المصادر',
    sources: 'المصادر',
    citations: 'الاستشهادات',
    uncited: 'مصادر بدون استشهاد',
    uncitedNote: 'مصدر محدش بيستشهد بيه لسه بيدعم أي ادعاء.',
    emptyTitle: 'مفيش أدلة مسجلة',
    emptyBody: 'سجّل أول مصدر، وبعدها استشهد بيه على منافس أو احتياج أو وجع أو اكتشاف.',
    noMatchTitle: 'مفيش مصدر مطابق للفلاتر',
    noMatchBody: 'امسح البحث والفلاتر لعرض كل المصادر.',
    resetFilters: 'إعادة ضبط الفلاتر',
    source: 'المصدر',
    publisher: 'الناشر',
    kind: 'النوع',
    cited: 'الاستشهادات',
    actions: 'إجراءات',
    cite: 'استشهد',
    open: 'افتح',
    withdraw: 'اسحب',
    withdrawTitle: 'تسحب الاستشهاد ده؟',
    withdrawBody: 'المصدر والسجل الاتنين بيفضلوا. اللي بيتشال هو الادعاء إن الصفحة دي بتدعمه.',
    unsupported: 'مفيش سجل مستشهد بيه من المصدر ده.',
    capability: 'القدرة',
    url: 'الرابط',
    titleField: 'العنوان',
    publisherField: 'الناشر',
    sourceType: 'نوع المصدر',
    notes: 'ملاحظات',
    fetchedAt: 'تاريخ الجلب',
    recordType: 'نوع السجل',
    record: 'السجل',
    chooseRecord: 'اختار السجل',
    loadingRecords: 'بنحمّل السجلات',
    noRecords: 'مفيش سجل من النوع ده في مساحة العمل لسه.',
    recordsFailed: 'السجلات ماتحمّلتش. اختار النوع تاني.',
    showMore: 'اعرض أكتر',
    save: 'حفظ',
    saved: 'تم حفظ المصدر.',
    citedToast: 'تم تسجيل الاستشهاد.',
    alreadyCited: 'الاستشهاد ده موجود بالفعل.',
    withdrawn: 'تم سحب الاستشهاد.',
    cancel: 'إلغاء',
    close: 'إغلاق',
  },
};

const ENTITY_TYPES = ['competitor', 'service', 'presence', 'digital', 'pricing', 'review', 'need', 'pain', 'finding'] as const;
const SOURCE_TYPES = ['competitor_page', 'product_page', 'news', 'reddit', 'job_post', 'sector_analysis', 'other'] as const;

/** The page the screen starts with, and the most the API returns in one. */
const PAGE = 50;
const MAX_SOURCES = 200;

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', {
    dateStyle: 'medium',
  }).format(parsed);
}

export function EvidenceLibraryView() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const copy = COPY[locale === 'ar' ? 'ar' : 'en'];
  const recordTypes = RECORD_TYPE_LABELS[locale];
  const sourceTypes = SOURCE_TYPE_LABELS[locale];
  const { showToast } = useToast();
  const [library, setLibrary] = useState<EvidenceLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [entityType, setEntityType] = useState<string>('all');
  const [sourceType, setSourceType] = useState<string>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [citeTarget, setCiteTarget] = useState<EvidenceSource | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<{ id: string } | null>(null);
  const ownerUid = user?.uid ?? null;
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  // One request for the word that was typed, not one per letter.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // A different question starts from its own first page.
  useEffect(() => setLimit(PAGE), [search, entityType, sourceType]);

  useEffect(() => {
    if (!ownerUid) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void fetchEvidenceLibrary({ search, entityType, sourceType, limit })
      .then((next) => {
        if (guard.isCurrent(requestId)) setLibrary(next);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [ownerUid, search, entityType, sourceType, limit, reload, locale, guard]);

  const refresh = () => setReload((count) => count + 1);
  const filtered = search || entityType !== 'all' || sourceType !== 'all';
  const summary = library?.summary;

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={
          <PageHeaderActions primary={<Button onClick={() => setAddOpen(true)}>{copy.add}</Button>} />
        }
      />

      {summary && (
        <div className="crm-grid-4">
          <Card className="crm-stat">
            <p className="crm-stat-label">{copy.sources}</p>
            <p className="crm-stat-value font-mono-tech tabular-nums">{formatNumber(summary.sources)}</p>
          </Card>
          <Card className="crm-stat">
            <p className="crm-stat-label">{copy.citations}</p>
            <p className="crm-stat-value font-mono-tech tabular-nums">{formatNumber(summary.links)}</p>
          </Card>
          <Card className="crm-stat">
            <p className="crm-stat-label">{copy.uncited}</p>
            <p
              className={`crm-stat-value font-mono-tech tabular-nums ${
                summary.uncitedSources > 0 ? 'text-[var(--warning-text)]' : ''
              }`}
            >
              {formatNumber(summary.uncitedSources)}
            </p>
            <p className="text-2xs text-[var(--muted-foreground)]">{copy.uncitedNote}</p>
          </Card>
        </div>
      )}

      <Card className="crm-panel">
        <div className="crm-filter-grid">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder={copy.search}
            className="crm-filter-search"
          />
          <Select
            aria-label={copy.recordType}
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            className="h-9"
          >
            <option value="all">{copy.allTypes}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {recordTypes[type]}
              </option>
            ))}
          </Select>
          <Select
            aria-label={copy.sourceType}
            value={sourceType}
            onChange={(event) => setSourceType(event.target.value)}
            className="h-9"
          >
            <option value="all">{copy.allSources}</option>
            {SOURCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {sourceTypes[type]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {loading && !library ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : !library || library.sources.length === 0 ? (
        <EmptyState
          icon={Library}
          headingLevel={2}
          title={filtered ? copy.noMatchTitle : copy.emptyTitle}
          description={filtered ? copy.noMatchBody : copy.emptyBody}
          action={
            filtered ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchInput('');
                  setSearch('');
                  setEntityType('all');
                  setSourceType('all');
                }}
              >
                {copy.resetFilters}
              </Button>
            ) : (
              <Button onClick={() => setAddOpen(true)}>{copy.add}</Button>
            )
          }
        />
      ) : (
        <div className="crm-stack">
          {library.sources.map((source) => (
            <Card key={source.id} className="crm-panel">
              <div className="crm-row" data-justify="between" data-align="start">
                <div className="crm-stack" data-space="tight">
                  <p className="text-sm font-semibold text-[var(--foreground)]">
                    {source.title || source.url}
                  </p>
                  {/* The stored URL is a value, not a label: the name is the link and the bare
                      domain sits beside it, the same as every other link to a site in the product. */}
                  <WebsiteLink url={source.url} label={source.title || bareDomain(source.url) || source.url} className="text-2xs" />
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    {[source.publisher, source.sourceType ? sourceTypes[source.sourceType] ?? source.sourceType : null, formatDate(source.fetchedAt, locale)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="crm-row">
                  <StatusText tone={source.citationCount > 0 ? 'success' : 'warning'}>
                    {copy.cited}: {formatNumber(source.citationCount)}
                  </StatusText>
                  <Button variant="secondary" onClick={() => setCiteTarget(source)}>
                    {copy.cite}
                  </Button>
                </div>
              </div>

              {source.notes && (
                <p className="text-xs text-[var(--muted-foreground)]">{source.notes}</p>
              )}

              {source.citations.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">{copy.unsupported}</p>
              ) : (
                <ul className="crm-stack" data-space="loose">
                  {source.citations.map((citation) => (
                    <li
                      key={citation.id}
                      className="crm-tile crm-row text-xs"
                      data-justify="between"
                    >
                      <span className="crm-row" data-space="tight">
                        <span className="font-medium">{citation.label ?? citation.entityId}</span>
                        <span className="text-2xs text-[var(--muted-foreground)]">
                          {recordTypes[citation.entityType] ?? citation.entityType}
                          {citation.capabilityKey ? ` · ${copy.capability}: ${citation.capabilityKey}` : ''}
                        </span>
                      </span>
                      <Button variant="ghost" onClick={() => setWithdrawTarget({ id: citation.id })}>
                        {copy.withdraw}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
          {library.sources.length >= limit && limit < MAX_SOURCES && (
            <div className="crm-row">
              <Button variant="secondary" loading={loading} onClick={() => setLimit((current) => Math.min(current + PAGE, MAX_SOURCES))}>
                {copy.showMore}
              </Button>
            </div>
          )}
        </div>
      )}

      <AddSourceDialog
        open={addOpen}
        copy={copy}
        onClose={() => setAddOpen(false)}
        onSaved={() => {
          setAddOpen(false);
          showToast(copy.saved, 'success');
          refresh();
        }}
        onError={(message) => showToast(message, 'error')}
      />

      <CiteDialog
        source={citeTarget}
        copy={copy}
        onClose={() => setCiteTarget(null)}
        onCited={(alreadyLinked) => {
          setCiteTarget(null);
          showToast(alreadyLinked ? copy.alreadyCited : copy.citedToast, 'success');
          refresh();
        }}
        onError={(message) => showToast(message, 'error')}
      />

      <Dialog
        open={Boolean(withdrawTarget)}
        onClose={() => setWithdrawTarget(null)}
        title={copy.withdrawTitle}
        closeLabel={copy.close}
        footer={
          <div className="crm-row" data-justify="end">
            <Button variant="ghost" onClick={() => setWithdrawTarget(null)}>
              {copy.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!withdrawTarget) return;
                try {
                  await withdrawCitation(withdrawTarget.id);
                  setWithdrawTarget(null);
                  showToast(copy.withdrawn, 'success');
                  refresh();
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                }
              }}
            >
              {copy.withdraw}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--muted-foreground)]">{copy.withdrawBody}</p>
      </Dialog>
    </div>
  );
}

function AddSourceDialog({
  open,
  copy,
  onClose,
  onSaved,
  onError,
}: {
  open: boolean;
  copy: CopyStrings;
  onClose: () => void;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const { locale } = useI18n();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [publisher, setPublisher] = useState('');
  const [sourceType, setSourceType] = useState<string>('competitor_page');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.add}
      closeLabel={copy.close}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button
            loading={saving}
            disabled={!url.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await saveEvidenceSource({ url, title, publisher, sourceType, notes });
                setUrl('');
                setTitle('');
                setPublisher('');
                setNotes('');
                onSaved();
              } catch (err) {
                onError(formatAppError(err, locale));
              } finally {
                setSaving(false);
              }
            }}
          >
            {copy.save}
          </Button>
        </div>
      }
    >
      <div className="crm-stack">
        <FormField label={copy.url} required>
          <Input value={url} onChange={(event) => setUrl(event.target.value)} inputMode="url" />
        </FormField>
        <FormField label={copy.titleField}>
          <Input value={title} onChange={(event) => setTitle(event.target.value)} />
        </FormField>
        <FormField label={copy.publisherField}>
          <Input value={publisher} onChange={(event) => setPublisher(event.target.value)} />
        </FormField>
        <FormField label={copy.sourceType}>
          <Select value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
            {SOURCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {SOURCE_TYPE_LABELS[locale][type]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={copy.notes}>
          <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
        </FormField>
      </div>
    </Dialog>
  );
}

function CiteDialog({
  source,
  copy,
  onClose,
  onCited,
  onError,
}: {
  source: EvidenceSource | null;
  copy: CopyStrings;
  onClose: () => void;
  onCited: (alreadyLinked: boolean) => void;
  onError: (message: string) => void;
}) {
  const { locale } = useI18n();
  const [entityType, setEntityType] = useState<string>('competitor');
  const [entityId, setEntityId] = useState('');
  const [capabilityKey, setCapabilityKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [records, setRecords] = useState<CitableRecord[] | null>(null);
  const [recordsFailed, setRecordsFailed] = useState(false);
  const isOpen = Boolean(source);

  // The record is chosen by name. Its id is not shown anywhere in the product, so a field that asked
  // for one could only be filled from the database.
  useEffect(() => {
    if (!isOpen) return;
    let live = true;
    setEntityId('');
    setRecords(null);
    setRecordsFailed(false);
    listCitableRecords(entityType)
      .then((next) => { if (live) setRecords(next); })
      .catch(() => { if (live) setRecordsFailed(true); });
    return () => { live = false; };
  }, [isOpen, entityType]);

  return (
    <Dialog
      open={Boolean(source)}
      onClose={onClose}
      title={copy.cite}
      subtitle={source?.title ?? source?.url}
      closeLabel={copy.close}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button
            loading={saving}
            disabled={!entityId}
            onClick={async () => {
              if (!source) return;
              setSaving(true);
              try {
                const result = await citeEvidence({
                  sourceId: source.id,
                  entityType,
                  entityId,
                  capabilityKey: entityType === 'service' ? capabilityKey : undefined,
                });
                setEntityId('');
                setCapabilityKey('');
                onCited(result.alreadyLinked);
              } catch (err) {
                onError(formatAppError(err, locale));
              } finally {
                setSaving(false);
              }
            }}
          >
            {copy.save}
          </Button>
        </div>
      }
    >
      <div className="crm-stack">
        <FormField label={copy.recordType} required>
          <Select value={entityType} onChange={(event) => setEntityType(event.target.value)}>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {RECORD_TYPE_LABELS[locale][type]}
              </option>
            ))}
          </Select>
        </FormField>
        {recordsFailed ? (
          <p role="alert" className="text-xs text-[var(--error-text)]">{copy.recordsFailed}</p>
        ) : records && records.length === 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">{copy.noRecords}</p>
        ) : (
          <FormField label={copy.record} required>
            <Select value={entityId} onValueChange={setEntityId} disabled={!records} searchable>
              <option value="">{records ? copy.chooseRecord : copy.loadingRecords}</option>
              {(records ?? []).map((record) => (
                <option key={record.id} value={record.id}>
                  {record.label}
                </option>
              ))}
            </Select>
          </FormField>
        )}
        {entityType === 'service' && (
          <FormField label={copy.capability}>
            <Input value={capabilityKey} onChange={(event) => setCapabilityKey(event.target.value)} />
          </FormField>
        )}
      </div>
    </Dialog>
  );
}
