import { useCallback, useEffect, useState } from 'react';
import { formatAppError } from '@aqar/shared-utils';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { Button, Card, Select, Textarea } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import { Inset } from '@aqar/ui/layout';
import {
  fetchCompanyTimeline,
  logInteraction,
  type CommsChannel,
  type CommsDirection,
  type CommsEvent,
} from '../crm/commsService';

/**
 * What the customer said and what we sent, newest first.
 *
 * Both the email agent's messages and the summaries he writes himself come from the same table, so
 * this is one history, in one order. Direction is the first thing the eye should catch: inward
 * messages carry their own colour and arrow, outward ones the other.
 */
export function CompanyTimeline({ companyId, timezone }: { companyId: string; timezone: string }) {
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

  const when = (iso: string) => formatDateTime(new Date(iso), locale, timezone);

  return (
    <Card className="crm-panel">
      <div className="crm-row" data-wrap="false" data-justify="between">
        <div>
          <h3 className="text-sm font-semibold">{t('comms.title')}</h3>
          <p className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">{t('comms.subtitle')}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen((value) => !value)}>
          <Plus className="h-3.5 w-3.5" />
          <span>{t('comms.log')}</span>
        </Button>
      </div>

      {open && (
        <Inset>
          <div className="crm-grid-2">
            <label className="text-2xs text-[var(--muted-foreground)]">
              {t('comms.channel')}
              <Select
                className="mt-[var(--space-1)] w-full"
                value={channel}
                onChange={(event) => setChannel(event.target.value as CommsChannel)}
              >
                <option value="call">{t('comms.channels.call')}</option>
                <option value="whatsapp">{t('comms.channels.whatsapp')}</option>
                <option value="email">{t('comms.channels.email')}</option>
                <option value="note">{t('comms.channels.note')}</option>
              </Select>
            </label>
            <label className="text-2xs text-[var(--muted-foreground)]">
              {t('comms.direction')}
              <Select
                className="mt-[var(--space-1)] w-full"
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
          <div className="crm-row" data-wrap="false">
            <Button size="sm" onClick={() => void save()} disabled={saving || !body.trim()}>
              {t('common.save')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              {t('common.cancel')}
            </Button>
          </div>
        </Inset>
      )}

      {error && <p className="text-xs text-[var(--error-text)]">{error}</p>}

      {loading ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('common.loading')}</p>
      ) : events.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('comms.empty')}</p>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {events.map((event) => {
            const inward = event.direction === 'in';
            return (
              <div key={event.id} className="py-[var(--space-3)] first:pt-[var(--space-0)] last:pb-[var(--space-0)]">
                <div className="crm-row" data-wrap="false" data-justify="between">
                  <div className="crm-row" data-wrap="false">
                    <span
                      className={`inline-flex items-center gap-[var(--space-1)] rounded-[var(--radius-pill)] px-[var(--space-2)] py-[var(--space-1)] text-2xs font-medium ${
                        inward
                          ? 'bg-[var(--accent)]/15 text-[var(--accent-text)]'
                          : 'bg-[var(--muted)] text-[var(--muted-foreground)]'
                      }`}
                    >
                      {inward ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                      {t(`comms.directions.${event.direction}`)}
                    </span>
                    <span className="text-2xs text-[var(--muted-foreground)]">
                      {t(`comms.channels.${event.channel}`)}
                    </span>
                    {event.source === 'campaign' && (
                      <span className="text-2xs text-[var(--muted-foreground)]">· {t('comms.fromCampaign')}</span>
                    )}
                  </div>
                  <span className="text-2xs tabular-nums text-[var(--muted-foreground)]">{when(event.occurred_at)}</span>
                </div>
                {event.subject && <p className="mt-[var(--space-1)] text-sm font-medium">{event.subject}</p>}
                <p className="mt-[var(--space-1)] whitespace-pre-wrap text-sm text-[var(--foreground)]">{event.body}</p>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
