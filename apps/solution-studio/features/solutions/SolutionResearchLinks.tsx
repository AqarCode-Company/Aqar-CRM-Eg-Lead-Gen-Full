import { useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { Alert } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import type { Locale } from '@aqar/i18n';

type Link = { findingId: string; findingBody: string; projectId: string };

export function SolutionResearchLinks({ briefId, locale }: { briefId: string; locale: Locale }) {
  const [links, setLinks] = useState<Link[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setError(false);
    callApi<{ links: Link[] }>('research-brief-links', { briefId }).then(
      (result) => {
        if (!live) return;
        if (Array.isArray(result?.links)) setLinks(result.links);
        else setError(true);
      },
      () => { if (live) setError(true); },
    );
    return () => { live = false; };
  }, [briefId]);
  const ar = locale === 'ar';
  return (
    <SectionCard title={ar ? 'نتائج البحث المرتبطة' : 'Linked research findings'} count={links.length || null}>
      {error && <Alert tone="error">{ar ? 'تعذر تحميل نتائج البحث.' : 'Could not load research findings.'}</Alert>}
      <ul className="crm-stack">
        {links.map((link) => (
          <li key={link.findingId}>
            <a className="underline" dir="auto" href={`${DEFAULT_APP_URLS['market-research']}/research/${encodeURIComponent(link.projectId)}`}>
              {link.findingBody}
            </a>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
