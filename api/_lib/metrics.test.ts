import { describe, expect, it, beforeEach } from 'vitest';
import { increment, observe, renderPrometheus, resetMetrics, snapshot, statusClass } from './metrics';

describe('metrics registry', () => {
  beforeEach(() => resetMetrics());

  it('counts by label and renders the Prometheus format', () => {
    increment('crm_api_requests_total', { action: 'board', status: '2xx' });
    increment('crm_api_requests_total', { action: 'board', status: '2xx' });
    increment('crm_api_requests_total', { action: 'query', status: '4xx' });
    const text = renderPrometheus();
    expect(text).toContain('# TYPE crm_api_requests_total counter');
    expect(text).toContain('crm_api_requests_total{action="board",status="2xx"} 2');
    expect(text).toContain('crm_api_requests_total{action="query",status="4xx"} 1');
  });

  it('renders a histogram with cumulative buckets, a sum and a count', () => {
    observe('crm_api_duration_seconds', 0.02, { action: 'board' });
    observe('crm_api_duration_seconds', 0.4, { action: 'board' });
    const text = renderPrometheus();
    expect(text).toContain('crm_api_duration_seconds_bucket{action="board",le="0.025"} 1');
    expect(text).toContain('crm_api_duration_seconds_bucket{action="board",le="0.5"} 2');
    expect(text).toContain('crm_api_duration_seconds_bucket{action="board",le="+Inf"} 2');
    expect(text).toContain('crm_api_duration_seconds_count{action="board"} 2');
    expect(text).toMatch(/crm_api_duration_seconds_sum\{action="board"\} 0\.42/);
  });

  it('keeps the label set to the action and the status class, so cardinality stays bounded', () => {
    expect(statusClass(200)).toBe('2xx');
    expect(statusClass(404)).toBe('4xx');
    expect(statusClass(503)).toBe('5xx');
    increment('crm_api_requests_total', { action: 'board', status: statusClass(500) });
    const [entry] = snapshot().counters;
    expect(Object.keys(entry.labels).sort()).toEqual(['action', 'status']);
  });
});
