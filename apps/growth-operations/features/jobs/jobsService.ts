/**
 * Queued work. A job is created once, then worked in small batches by repeated calls, so the screen
 * stays responsive and the stop control lands between two sites.
 */
import { callApi } from '@aqar/api-client';

export interface Job {
  id: string;
  kind: string;
  status: 'queued' | 'running' | 'stopped' | 'done' | 'failed';
  total: number;
  done: number;
  failed: number;
  skipped: number;
  proposals: number;
  per_domain_cap: number;
  stop_requested: boolean;
  last_error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface JobItem {
  id: string;
  company_id: string;
  name_ar: string | null;
  domain: string | null;
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  proposals: number;
  error: string | null;
  finished_at: string | null;
}

export async function fetchJobs(): Promise<Job[]> {
  const response = await callApi<{ jobs: Job[] }>('jobs', {});
  return response.jobs ?? [];
}

export async function fetchJob(id: string): Promise<{ job: Job; items: JobItem[] }> {
  return callApi('job-get', { id });
}

export async function createExtractionJob(perDomainCap: number): Promise<{ id: string; total: number; skipped: number }> {
  return callApi('job-create', { perDomainCap });
}

export async function runJobStep(id: string, batch = 2): Promise<{ job: Job; worked: number; found: number; failed: number }> {
  return callApi('job-step', { id, batch });
}

export async function stopJob(id: string): Promise<{ job: Job }> {
  return callApi('job-stop', { id });
}
