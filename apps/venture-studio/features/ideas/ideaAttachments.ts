/**
 * An idea's attachments: the file goes to the bucket this repository already uses, the row and its
 * audit entry are written together by the server, and this file lists what came back.
 *
 * The browser sends the file as base64 in the JSON body because the API has one body reader and it
 * reads JSON. The size limit is the server's (5 MiB of bytes); this file asks the server for it so
 * the screen can refuse a file before uploading it rather than after.
 */
import { callApi } from '@aqar/api-client';

export interface IdeaAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  notes: string | null;
  externalUrl: string | null;
  uploadedBy: string | null;
  createdAt: string;
  /** A time-limited link to the stored file, or null when storage is not configured. */
  downloadUrl: string | null;
}

export interface AttachmentPage {
  attachments: IdeaAttachment[];
  maxBytes: number;
}

export function listIdeaAttachments(input: { entityId: string; limit?: number }): Promise<AttachmentPage> {
  return callApi('attachments-page', { entity: 'idea', ...input });
}

/** Reads the file as base64 and hands it to the API. The caller decides when to call it. */
export async function uploadIdeaAttachment(input: {
  entityId: string;
  file: File;
  notes?: string;
}): Promise<{ attachment: IdeaAttachment }> {
  const contentBase64 = await readAsBase64(input.file);
  return callApi('attachment-upload', {
    entity: 'idea',
    entityId: input.entityId,
    fileName: input.file.name,
    mimeType: input.file.type || 'application/octet-stream',
    notes: input.notes,
    contentBase64,
  });
}

/**
 * `FileReader` rather than `arrayBuffer()` plus a manual encoder: it is the one path that exists in
 * every browser this app runs in, and it streams nothing into the main thread that a 5 MiB file can
 * stall.
 */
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
