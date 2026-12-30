import { addonSelectionIssues, type WebsiteAddon } from '@aqar/contracts/website-pricing';
import { Alert } from '@aqar/ui/layout';
import { useI18n } from '@aqar/i18n';

export function AddonRuleNotice({ selected, catalog }: { selected: string[]; catalog: WebsiteAddon[] }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const issues = addonSelectionIssues(selected, catalog);
  if (!issues.length) return null;
  const name = (id: string) => {
    const item = catalog.find(addon => addon.id === id);
    return item ? ar ? item.nameAr : item.nameEn : id;
  };
  return <Alert tone="warning">
    <ul>
      {issues.map(issue => <li key={`${issue.kind}:${issue.addonId}:${issue.relatedId}`}>
        {issue.kind === 'requires'
          ? ar ? `${name(issue.addonId)} تحتاج ${name(issue.relatedId)}.` : `${name(issue.addonId)} requires ${name(issue.relatedId)}.`
          : ar ? `${name(issue.addonId)} لا تجتمع مع ${name(issue.relatedId)}.` : `${name(issue.addonId)} cannot be combined with ${name(issue.relatedId)}.`}
      </li>)}
    </ul>
  </Alert>;
}
