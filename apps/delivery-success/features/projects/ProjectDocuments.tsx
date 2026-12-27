'use client';
import { useCallback, useEffect, useState } from 'react';
import { LoadingState } from '@aqar/ui/primitives';
import { FilePicker } from '@aqar/ui/file-picker';
import { listProjectDocuments, uploadProjectDocument, type ProjectDocument } from './projectDocumentService';

/**
 * The client documents of one project.
 *
 * Every row is a real `crm.attachments` row whose parent is this project, and every download link is
 * signed by the server for a few minutes: the bucket is never public, so the screen cannot build a
 * link of its own.
 */
export function ProjectDocuments({
  projectId,
  copy,
  onError,
}: {
  projectId: string;
  copy: {
    title: string;
    empty: string;
    upload: string;
    tooLarge: (limit: string) => string;
    failed: string;
    loadFailed: string;
  };
  onError: (message: string | null) => void;
}) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [maxBytes, setMaxBytes] = useState(5 * 1024 * 1024);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const page = await listProjectDocuments(projectId);
      setDocuments(page.documents);
      setMaxBytes(page.maxBytes);
      onError(null);
    } catch {
      onError(copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [projectId, copy.loadFailed, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (file: File) => {
    if (file.size > maxBytes) {
      onError(copy.tooLarge(formatBytes(maxBytes)));
      return;
    }
    setBusy(true);
    // A refusal from the last attempt belongs to that attempt, not to this one.
    onError(null);
    try {
      await uploadProjectDocument({ projectId, file });
      onError(null);
      await load();
    } catch {
      onError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-stack">
      <h3 className="crm-foundation-title">{copy.title}</h3>
      {loading ? (
        <LoadingState rows={2} />
      ) : documents.length === 0 ? (
        <p className="crm-foundation-text">{copy.empty}</p>
      ) : (
        <ul className="crm-stack">
          {documents.map((document) => (
            <li className="crm-row" key={document.id} data-justify="between">
              <span className="crm-foundation-text" dir="auto">
                {document.downloadUrl ? (
                  <a href={document.downloadUrl} className="crm-foundation-text" rel="noreferrer noopener">
                    {document.fileName}
                  </a>
                ) : (
                  document.fileName
                )}
                <span className="crm-foundation-text"> · {formatBytes(document.sizeBytes)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <FilePicker
        title={copy.upload}
        hint={copy.empty}
        disabled={busy}
        onFile={(file) => void upload(file)}
      />
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
