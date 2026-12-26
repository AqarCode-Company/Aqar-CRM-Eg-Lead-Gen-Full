/**
 * A project's client documents.
 *
 * These are the attachments the CRM already stores, not a second store beside them: migration 0046
 * gave `crm.attachments` a delivery-project parent, so the same upload, the same bucket and the same
 * audit entry serve a project as serve an idea or a company. The browser sends the file as base64
 * because the API has one body reader and it reads JSON; the size limit is the server's, and the
 * screen asks the server for it so a file can be refused before it is uploaded rather than after.
 */
import { callApi } from '@aqar/api-client';

export interface ProjectDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  notes: string | null;
  uploadedBy: string | null;
  createdAt: string;
  /** A time-limited link to the stored file, or null when storage is not configured. */
  downloadUrl: string | null;
}

export interface DocumentPage {
  documents: ProjectDocument[];
  maxBytes: number;
}

export async function listProjectDocuments(projectId: string): Promise<DocumentPage> {
  const result = await callApi<{ attachments?: unknown; maxBytes?: unknown }>('attachments-page', {
    entity: 'delivery_project',
    entityId: projectId,
  });
  return {
    documents: Array.isArray(result.attachments) ? (result.attachments as ProjectDocument[]) : [],
    maxBytes: typeof result.maxBytes === 'number' ? result.maxBytes : 5 * 1024 * 1024,
  };
}

export async function uploadProjectDocument(input: {
  projectId: string;
  file: File;
  notes?: string;
}): Promise<{ attachment: ProjectDocument }> {
  const contentBase64 = await readAsBase64(input.file);
  return callApi('attachment-upload', {
    entity: 'delivery_project',
    entityId: input.projectId,
    fileName: input.file.name,
    mimeType: input.file.type || 'application/octet-stream',
    notes: input.notes,
    contentBase64,
  });
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}
