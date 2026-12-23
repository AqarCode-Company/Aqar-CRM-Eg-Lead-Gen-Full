/**
 * The template screen's calls. Same authenticated data API as the rest of the app, under the
 * `templates-` actions.
 */
import { callApi } from '@aqar/api-client';

export type TemplateStatus = 'pending' | 'approved' | 'rejected' | 'paused';
export type TemplateCategory = 'utility' | 'marketing' | 'authentication';

export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  category: TemplateCategory;
  status: TemplateStatus;
  body: string | null;
  variables: string[];
  rejectedReason: string | null;
  updatedAt: string;
  accountName: string | null;
}

export interface TemplateAccount {
  id: string;
  displayName: string | null;
  waba: string | null;
}

export interface TemplatesResponse {
  templates: MessageTemplate[];
  accounts: TemplateAccount[];
  windowHours: number;
}

export async function fetchTemplates(): Promise<TemplatesResponse> {
  return callApi('templates-list', {});
}

export async function syncTemplates(): Promise<{ stored: number; approved: number; pending: number; rejected: number }> {
  return callApi('templates-sync', {});
}
