'use client';

import type { Locale } from '@aqar/i18n';
import { DEFAULT_APP_URLS } from '@aqar/ui/shell';
import { RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import type { ProjectBlueprint } from './projectService';

/** Show the current source blueprint linked to this project by Solution Studio. */
export function ProjectBlueprints({ blueprints, locale }: { blueprints: ProjectBlueprint[]; locale: Locale }) {
  const ar = locale === 'ar';
  return <SectionCard title={ar ? 'مخططات التسليم المرتبطة' : 'Linked delivery blueprints'}>
    {blueprints.map(blueprint => <section key={blueprint.id} className="crm-stack">
      {blueprint.summary && <h3 dir="auto">{blueprint.summary}</h3>}
      <a href={`${DEFAULT_APP_URLS['solution-studio']}/solutions/${encodeURIComponent(blueprint.briefId)}`}>
        {ar ? 'فتح الحل في الاستوديو' : 'Open solution in Studio'}
      </a>
      <RecordList label={ar ? 'خطوات المخطط' : 'Blueprint steps'}>
        {blueprint.steps.map(step => <RecordItem key={step.id}
          title={<span dir="auto">{step.position + 1}. {step.name}</span>}
          detail={step.detail ? <span dir="auto">{step.detail}</span> : undefined} />)}
      </RecordList>
    </section>)}
  </SectionCard>;
}
