import { describe, expect, it } from 'vitest';
import { EVENT_NAME, createTelemetry, redact, type TelemetryEvent } from './index';

const at = new Date('2026-12-21T10:00:00.000Z');

function collector() {
  const events: TelemetryEvent[] = [];
  return { sink: { record: (event: TelemetryEvent) => events.push(event) }, events };
}

describe('telemetry', () => {
  it('records a validated event with the app and a fixed clock', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { app: 'crm', now: () => at });
    telemetry.event('crm.company_saved', { id: 'c1' });
    expect(events).toEqual([
      { name: 'crm.company_saved', level: 'info', at: at.toISOString(), data: { app: 'crm', id: 'c1' } },
    ]);
  });

  it('drops an invalid name instead of throwing', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    expect(() => telemetry.event('Not A Name')).not.toThrow();
    expect(() => telemetry.event('single')).not.toThrow();
    expect(events).toHaveLength(0);
  });

  it('never sends a failing sink error to the product', () => {
    const telemetry = createTelemetry(
      {
        record: () => {
          throw new Error('sink is down');
        },
      },
      { now: () => at },
    );
    expect(() => telemetry.event('app.failed')).not.toThrow();
  });

  it('redacts sensitive keys at any depth, case-insensitively, including arrays', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    telemetry.event('auth.attempt', {
      Authorization: 'Bearer x',
      user: { EMAIL: 'a@b.c', name: 'A' },
      list: [{ token: 't' }, 'ok'],
    });
    expect(events[0].data).toEqual({
      Authorization: '[omitted]',
      user: { EMAIL: '[omitted]', name: 'A' },
      list: [{ token: '[omitted]' }, 'ok'],
    });
  });

  it('records an error name and code, never its message or stack', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    const error = Object.assign(new Error('secret provider text'), { code: 'PGRST500' });
    telemetry.error('db.query_failed', error, { table: 'companies' });
    const data = events[0].data as { error: { name: string; code: string }; table: string };
    expect(data.error).toEqual({ name: 'Error', code: 'PGRST500' });
    expect(JSON.stringify(events[0])).not.toContain('secret provider text');
    expect(data.table).toBe('companies');
  });

  it('keeps a child scope chain and leaves the parent unchanged', () => {
    const { sink, events } = collector();
    const telemetry = createTelemetry(sink, { now: () => at });
    telemetry.child('ideas').child('create').event('crm.idea_saved');
    telemetry.event('crm.root_event');
    expect(events[0].scope).toBe('ideas/create');
    expect(events[1].scope).toBeUndefined();
  });

  it('caps depth and handles circular data', () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    expect(redact(circular)).toEqual({ a: 1, self: '[circular]' });

    let deep: unknown = 'end';
    for (let index = 0; index < 8; index += 1) deep = { next: deep };
    expect(JSON.stringify(redact(deep))).toContain('[depth limit]');
  });

  it('matches the documented event name shape', () => {
    expect(EVENT_NAME.test('crm.company_saved')).toBe(true);
    expect(EVENT_NAME.test('single')).toBe(false);
    expect(EVENT_NAME.test('Crm.saved')).toBe(false);
  });
});
