import { useCallback, useEffect, useState } from 'react';
import { formatAppError } from '../../lib/errors';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { Button, Card, Select, Textarea } from '../../components/ui/Primitives';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime } from '../../lib/formatting';
import {
  fetchCompanyTimeline,
  logInteraction,
  type CommsChannel,
  type CommsDirection,
  type CommsEvent,
} from '../../services/commsService';

/**
 * What the customer said and what we sent, newest first.
 *
 * Both the email agent's messages and the summaries he writes himself come from the same table, so
 * this is one history, in one order. Direction is the first thing the eye should catch: inward
 * messages carry their own colour and arrow, outward ones the other.
 */
export function CompanyTimeline({ companyId }: { companyId: string }) {
  const { t, locale } = useI18n();
  const [events, setEvents] = useState<CommsEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<CommsChannel>('call');
  const [direction, setDirection] = useState<CommsDirection>('out');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await fetchCompanyTimeline(companyId));
    } catch (err) {
      setError(formatAppError(err, locale, t('comms.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [companyId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!body.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await logInteraction({ companyId, channel, direction, body: body.trim(), kind: 'summary' });
      setBody('');
      setOpen(false);
      await load();
    } catch (err) {
      setError(formatAppError(err, locale, t('comms.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  const when = (iso: string) => formatDateTime(new Date(iso), locale);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{t('comms.title')}</h3>
          <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{t('comms.subtitle')}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen((value) => !value)}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('comms.log')}</span>
        </Button>
      </div>

      {open && (
        <div className="rounded-lg border border-[var(--border)] p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-[var(--muted-foreground)]">
              {t('comms.channel')}
              <Select
                className="mt-1 w-full"
                value={channel}
                onChange={(event) => setChannel(event.target.value as CommsChannel)}
              >
                <option value="call">{t('comms.channels.call')}</option>
                <option value="whatsapp">{t('comms.channels.whatsapp')}</option>
                <option value="email">{t('comms.channels.email')}</option>
                <option value="note">{t('comms.channels.note')}</option>
              </Select>
            </label>
            <label className="text-[11px] text-[var(--muted-foreground)]">
              {t('comms.direction')}
              <Select
                className="mt-1 w-full"
                value={direction}
                onChange={(event) => setDirection(event.target.value as CommsDirection)}
              >
                <option value="out">{t('comms.directions.out')}</option>
                <option value="in">{t('comms.directions.in')}</option>
              </Select>
            </label>
          </div>
          <Textarea
            rows={3}
            value={body}
            placeholder={t('comms.placeholder')}
            onChange={(event) => setBody(event.target.value)}
          />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void save()} disabled={saving || !body.trim()}>
              {t('common.save')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-[var(--error)]">{error}</p>}

      {loading ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('common.loading')}</p>
      ) : events.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('comms.empty')}</p>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {events.map((event) => {
            const inward = event.direction === 'in';
            return (
              <div key={event.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        inward
                          ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                      }`}
                    >
                      {inward ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                      {t(`comms.directions.${event.direction}`)}
                    </span>
                    <span className="text-[11px] text-[var(--muted-foreground)]">
                      {t(`comms.channels.${event.channel}`)}
                    </span>
                    {event.source === 'campaign' && (
                      <span className="text-[11px] text-[var(--muted-foreground)]">· {t('comms.fromCampaign')}</span>
                    )}
                  </div>
                  <span className="text-[11px] tabular-nums text-[var(--muted-foreground)]">{when(event.occurred_at)}</span>
                </div>
                {event.subject && <p className="mt-1 text-sm font-medium">{event.subject}</p>}
                <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--foreground)]">{event.body}</p>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
