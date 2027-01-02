import { describe, expect, it, vi } from 'vitest';

/** The number is on the contact, not the company: the company table has no column for a mobile. */
const records = vi.hoisted(() => ({
  companies: [
    { id: 'c1', nameAr: 'فندق النيل', countryId: 'eg', normalizedName: 'فندق النيل', phoneE164: '+20223900100' },
    { id: 'c2', nameAr: 'فندق محذوف', countryId: 'eg', normalizedName: 'فندق محذوف', isDeleted: true },
  ],
  contacts: [
    { id: 'p1', companyId: 'c1', phoneE164: '+201062449499' },
    { id: 'p2', companyId: 'c2', phoneE164: '+201062449498' },
  ],
}));

vi.mock('@aqar/api-client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  collection: (_db: unknown, ...names: string[]) => names.at(-1),
  query: (name: string) => name,
  getDocs: async (name: keyof typeof records) => ({
    docs: records[name].map((record) => ({ id: record.id, data: () => record })),
  }),
}));

const { analyzeImportRows } = await import('./importService');

const analyze = (name: string, mobile: string) =>
  analyzeImportRows(
    'w1',
    [{ name, mobile }],
    { name: 'nameAr', mobile: 'mobileWhatsapp' },
    { sectorId: 's1', countryId: 'eg' },
    { countries: [{ id: 'eg', callingCode: '+20' }], regions: [], sectors: [], sources: [], tags: [], stages: [] } as unknown as Parameters<
      typeof analyzeImportRows
    >[4],
  );

describe('finding duplicates before an import', () => {
  it("matches a mobile stored on a company's contact, whatever the row is called", async () => {
    const [row] = await analyze('اسم تاني خالص', '01062449499');
    expect(row).toMatchObject({ category: 'duplicate', matchedCompanyId: 'c1' });
  });

  it('does not match the contact of a deleted company', async () => {
    const [row] = await analyze('فندق جديد', '01062449498');
    expect(row).toMatchObject({ category: 'new', matchedCompanyId: null });
  });
  it('warns when a phone-only match has a different company name and may be a shared contact', async () => {
    const [row] = await analyze('اسم مختلف عن الشركة الموجودة', '01062449499');
    expect(row).toMatchObject({ category: 'duplicate', matchedCompanyId: 'c1' });
    expect(row.warnings).toContain(
      'Phone number matches a differently named company/contact; confirm whether the contact is shared before skipping or inserting as a separate company.',
    );
  });

  it('warns when a different company name in the same import shares a phone number', async () => {
    const rows = await analyzeImportRows(
      'w1',
      [
        { name: 'Grand Babilon', mobile: '01012345678' },
        { name: 'Dimora', mobile: '01012345678' },
      ],
      { name: 'nameAr', mobile: 'mobileWhatsapp' },
      { sectorId: 's1', countryId: 'eg' },
      { countries: [{ id: 'eg', callingCode: '+20' }], regions: [], sectors: [], sources: [], tags: [], stages: [] } as unknown as Parameters<
        typeof analyzeImportRows
      >[4],
    );
    expect(rows[1]).toMatchObject({ category: 'new', matchedCompanyId: null });
    expect(rows[1]?.warnings).toContain(
      'Phone number is also present on another row in this import with a different company name; confirm whether the contact is shared before importing separately.',
    );
  });

});
