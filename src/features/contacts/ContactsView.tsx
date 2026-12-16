import { useEffect, useMemo, useState } from 'react';
import { Download, MessageSquare, Phone, Users } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { buildContactExportRows, exportRowsToCsv } from '../../lib/export-utils';
import { formatNumber } from '../../lib/formatting';
import { matchesNormalizedQuery } from '../../lib/normalization';
import { buildTelUrl, buildWhatsAppUrl } from '../../lib/phone';
import { listContacts, queryCompanies } from '../../services/crmService';
import type { Contact } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SearchInput,
} from '../../components/ui/Primitives';

interface ContactsViewProps {
  onSelectCompany: (companyId: string) => void;
  refreshTick: number;
}

export function ContactsView({ onSelectCompany, refreshTick }: ContactsViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companyNameMap, setCompanyNameMap] = useState<Map<string, string>>(new Map());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [items, companiesRes] = await Promise.all([
        listContacts(user.uid, 250),
        queryCompanies(user.uid, {}, 250, null),
      ]);
      const nameMap = new Map<string, string>();
      for (const c of companiesRes.items) {
        nameMap.set(c.id, c.nameAr || c.nameEn || c.id);
      }
      setCompanyNameMap(nameMap);
      setContacts(items);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.uid, refreshTick]);

  const filtered = useMemo(
    () =>
      contacts.filter((c) => {
        const companyName = companyNameMap.get(c.companyId) ?? '';
        return matchesNormalizedQuery(
          `${c.fullName} ${c.jobTitle ?? ''} ${companyName} ${c.phone ?? ''} ${c.email ?? ''}`,
          search,
        );
      }),
    [contacts, companyNameMap, search],
  );

  const handleExportCsv = () => {
    if (filtered.length === 0) {
      showToast(t('common.noData'), 'error');
      return;
    }
    const rows = buildContactExportRows(filtered, companyNameMap, locale);
    const stamp = new Date().toISOString().slice(0, 10);
    exportRowsToCsv(rows, `aqarcode_contacts_${stamp}.csv`);
    showToast(`${t('common.exportedRows')}: ${formatNumber(rows.length)}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('contacts.title')}</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">{t('contacts.subtitle')}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={loading || filtered.length === 0}
          onClick={handleExportCsv}
        >
          <Download className="w-4 h-4" />
          <span>{t('common.exportCsv')}</span>
        </Button>
      </div>

      <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('common.search')}
          className="max-w-md flex-1"
        />
        {!loading && !error && (
          <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
            {formatNumber(filtered.length)} {t('common.total')}
          </span>
        )}
      </Card>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={Users} title={t('common.noData')} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map((ct) => {
            const telUrl = buildTelUrl(ct.phoneE164, ct.phone);
            const waUrl = ct.hasWhatsapp ? buildWhatsAppUrl(ct.phoneE164) : null;
            const companyLabel = companyNameMap.get(ct.companyId);
            return (
              <Card key={ct.id} className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectCompany(ct.companyId)}
                    className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--accent)] text-start truncate block cursor-pointer"
                  >
                    {ct.fullName}
                  </button>
                  <div className="text-xs text-[var(--muted-foreground)] truncate">
                    {ct.jobTitle || '—'}
                    {companyLabel ? ` · ${companyLabel}` : ''}
                    {ct.isPrimary ? ` · ${t('contacts.isPrimary')}` : ''}
                  </div>
                  <div className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]" dir="ltr">
                    {ct.phoneE164 || ct.phone || '—'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {telUrl && (
                    <a
                      href={telUrl}
                      className="p-2 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
                      title={t('contacts.callNow')}
                    >
                      <Phone className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </a>
                  )}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
                      title={t('contacts.whatsappOpen')}
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
                    </a>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
