/** A saved copy of a brief, in the shape `solution-brief-get` returns it. */
export interface VersionSnapshot {
  brief: {
    title: string;
    problem: string;
    proposedSolution: string;
    scopeIncluded: string;
    scopeExcluded: string;
    feasibilityVerdict: string;
    feasibilityNotes: string;
    status: string;
  };
  requirements: Array<{ id: string; statement: string; kind: string; priority: string }>;
  risks: Array<{ id: string; description: string; severity: string; mitigation: string }>;
  features: Array<{ id: string; title: string; description: string; priority: string; status: string }>;
  blueprint: { summary: string; status: string } | null;
  steps: Array<{ id: string; name: string; detail: string; featureId: string | null; estimateDays: number | null }>;
}

export interface SolutionVersion {
  id: string;
  versionNo: number;
  kind: 'version' | 'alternative';
  label: string;
  /** Null when the stored copy holds no brief, so there is nothing to compare. */
  snapshot: VersionSnapshot | null;
}

export type BriefField = keyof VersionSnapshot['brief'] | 'blueprintSummary' | 'blueprintStatus';
export type VersionList = 'requirements' | 'risks' | 'features' | 'steps';

export interface VersionDifferences {
  fields: Array<{ field: BriefField; first: string; second: string }>;
  /** One entry per row that differs. A missing side means the row is only in the other version. */
  lists: Array<{ list: VersionList; id: string; first?: string[]; second?: string[] }>;
}

const BRIEF_FIELDS = [
  'title', 'problem', 'proposedSolution', 'scopeIncluded', 'scopeExcluded', 'feasibilityVerdict', 'feasibilityNotes', 'status',
] as const;
const LISTS = ['requirements', 'risks', 'features', 'steps'] as const;

/** Each row as the parts a reader compares, keyed by the row's own id. */
function rowsOf(snapshot: VersionSnapshot, list: VersionList): Map<string, string[]> {
  switch (list) {
    case 'requirements':
      return new Map(snapshot.requirements.map((r) => [r.id, [r.statement, r.kind, r.priority]]));
    case 'risks':
      return new Map(snapshot.risks.map((r) => [r.id, [r.description, r.severity, r.mitigation]]));
    case 'features':
      return new Map(snapshot.features.map((f) => [f.id, [f.title, f.priority, f.status, f.description]]));
    case 'steps': {
      const titles = new Map(snapshot.features.map((f) => [f.id, f.title]));
      return new Map(snapshot.steps.map((s, index) => [s.id, [
        `${index + 1}. ${s.name}`, s.detail, s.featureId ? titles.get(s.featureId) ?? '' : '',
        s.estimateDays === null ? '' : String(s.estimateDays),
      ]]));
    }
  }
}

/** Everything that differs between two saved versions, and nothing that is the same in both. */
export function compareSnapshots(first: VersionSnapshot, second: VersionSnapshot): VersionDifferences {
  const pairs: VersionDifferences['fields'] = [
    ...BRIEF_FIELDS.map((field) => ({ field, first: first.brief[field], second: second.brief[field] })),
    { field: 'blueprintSummary', first: first.blueprint?.summary ?? '', second: second.blueprint?.summary ?? '' },
    { field: 'blueprintStatus', first: first.blueprint?.status ?? '', second: second.blueprint?.status ?? '' },
  ];
  const lists = LISTS.flatMap((list) => {
    const before = rowsOf(first, list);
    const after = rowsOf(second, list);
    return [...new Set([...before.keys(), ...after.keys()])]
      .map((id) => ({ list, id, first: before.get(id), second: after.get(id) }))
      .filter((row) => JSON.stringify(row.first) !== JSON.stringify(row.second));
  });
  return { fields: pairs.filter((pair) => pair.first !== pair.second), lists };
}
