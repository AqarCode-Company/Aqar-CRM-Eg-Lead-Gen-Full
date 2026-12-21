import { ExternalLink } from 'lucide-react';
import { bareDomain, usableUrl } from '@aqar/shared-utils';

/**
 * A link to a company's site, with the name as the link text.
 *
 * The URL itself is never the label. The name is the link, the bare domain sits beside it as quiet
 * secondary text, and a value that is not an openable http(s) URL is not turned into a link and is
 * not printed either: a broken value shows the name and nothing else, rather than raw text the
 * reader has to decode.
 */
export function WebsiteLink({
  url,
  label,
  className = '',
  showDomain = true,
}: {
  url: string | null | undefined;
  label: string;
  className?: string;
  showDomain?: boolean;
}) {
  const href = usableUrl(url);
  const domain = bareDomain(url);

  if (!href) {
    return <span className={className}>{label}</span>;
  }

  return (
    <span className={`inline-flex min-w-0 items-baseline gap-[var(--space-2)] ${className}`}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => event.stopPropagation()}
        className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[var(--foreground)] hover:text-[var(--accent-text)] hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
      >
        <span className="truncate">{label}</span>
        <ExternalLink className="size-3 shrink-0 text-[var(--muted-foreground)]" aria-hidden="true" />
      </a>
      {showDomain && domain && (
        <span dir="ltr" className="shrink-0 truncate text-2xs text-[var(--muted-foreground)]">
          {domain}
        </span>
      )}
    </span>
  );
}
