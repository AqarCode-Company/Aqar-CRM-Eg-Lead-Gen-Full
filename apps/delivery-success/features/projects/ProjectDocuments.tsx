'use client';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@aqar/ui/layout';
import { DataCard, RecordItem, RecordList } from '@aqar/ui/workspace';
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
}: {
  projectId: string;
  copy: {
    title: string;
    empty: string;
    upload: string;
    tooLarge: (limit: string) => string;
    tooLargeHint: (limit: string) => string;
    failed: string;
    loadFailed: string;
  };
}) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maxBytes, setMaxBytes] = useState(5 * 1024 * 1024);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const page = await listProjectDocuments(projectId);
      setDocuments(page.documents);
      setMaxBytes(page.maxBytes);
      setError(null);
    } catch {
      setError(copy.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [projectId, copy.loadFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (file: File) => {
    if (file.size > maxBytes) {
      setError(copy.tooLarge(formatBytes(maxBytes)));
      return;
    }
    setBusy(true);
    // A refusal from the last attempt belongs to that attempt, not to this one.
    setError(null);
    try {
      await uploadProjectDocument({ projectId, file });
      setError(null);
      await load();
    } catch {
      setError(copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DataCard
      title={copy.title}
      count={documents.length || null}
      loading={loading && documents.length === 0}
      loadingRows={2}
      empty={documents.length === 0 ? <p className="crm-card-heading-note">{copy.empty}</p> : null}
      footer={
        <div className="crm-stack">
          {error && <Alert tone="error">{error}</Alert>}
          <FilePicker title={copy.upload} hint={copy.tooLargeHint(formatBytes(maxBytes))} disabled={busy} onFile={(file) => void upload(file)} />
        </div>
      }
    >
      <RecordList label={copy.title}>
        {documents.map((document) => (
          <RecordItem
            key={document.id}
            title={
              document.downloadUrl ? (
                <a href={document.downloadUrl} rel="noreferrer noopener" dir="auto">
                  {document.fileName}
                </a>
              ) : (
                <span dir="auto">{document.fileName}</span>
              )
            }
            detail={formatBytes(document.sizeBytes)}
          />
        ))}
      </RecordList>
    </DataCard>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
