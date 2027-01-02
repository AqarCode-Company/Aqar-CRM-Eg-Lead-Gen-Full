import { describe, expect, it } from 'vitest';
import { GHARBIA_HOSPITALITY_LEADS_TSV } from './gharbiaHospitalityLeads';
import { GHARBIA_TRAVEL_LEADS_TSV } from './gharbiaTravelLeads';
import { GHARBIA_VENUES_LEADS_TSV } from './gharbiaVenuesLeads';
import { GHARBIA_REAL_ESTATE_LEADS_ROWS } from './gharbiaRealEstateLeads';

const MIN_PUBLISHED_PHONE_DIGITS = 5;

// Broad Gharbia bounds used as a guardrail, not as a replacement for address review.
const GHARBIA_BOUNDS = { minLat: 30.4, maxLat: 31.5, minLon: 30.4, maxLon: 31.8 };

function parseTsv(value: string): string[][] {
  return value.split('\n').filter((line) => line.trim().length > 0).map((line) => line.split('\t'));
}

function hasPublishedPhone(row: string[], indexes: number[]): boolean {
  return indexes.some((index) => (row[index] ?? '').replace(/\D/g, '').length >= MIN_PUBLISHED_PHONE_DIGITS);
}

function hasQualifiedSourceEvidence(row: string[], indexes: number[]): boolean {
  return indexes.some((index) => {
    const value = row[index] ?? '';
    const urls = value.match(/https?:\/\/[^\s]+/gi) ?? [];
    return urls.some((url) => {
      const isMapsUrl = /(?:google\.[^/]+\/maps|maps\.app\.goo\.gl)/i.test(url);
      if (!isMapsUrl) return true;
      return /\/maps\/place\/|maps\.app\.goo\.gl\//i.test(url) || /[?&]cid=/i.test(url);
    });
  });
}

function hasOutOfAreaMapPoint(row: string[], indexes: number[]): boolean {
  return indexes.some((index) => {
    const value = row[index] ?? '';
    const match = value.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
      ?? value.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (!match) return false;
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    return lat < GHARBIA_BOUNDS.minLat || lat > GHARBIA_BOUNDS.maxLat
      || lon < GHARBIA_BOUNDS.minLon || lon > GHARBIA_BOUNDS.maxLon;
  });
}

function invalidVerifiedRows(rows: string[][], statusIndex: number, phoneIndexes: number[], urlIndexes: number[]) {
  return rows.slice(1).filter((row) => row[statusIndex] === 'verified'
    && (!hasPublishedPhone(row, phoneIndexes) || !hasQualifiedSourceEvidence(row, urlIndexes) || hasOutOfAreaMapPoint(row, urlIndexes)));
}

describe('Gharbia sector verification contract', () => {
  it('keeps hospitality verified rows backed by a published phone and source URL', () => {
    const rows = parseTsv(GHARBIA_HOSPITALITY_LEADS_TSV);
    expect(invalidVerifiedRows(rows, 14, [4, 5], [13])).toEqual([]);
  });

  it('keeps travel verified rows backed by contact evidence and an in-area map point', () => {
    const rows = parseTsv(GHARBIA_TRAVEL_LEADS_TSV);
    expect(invalidVerifiedRows(rows, 14, [4, 5], [13])).toEqual([]);
  });

  it('keeps venues verified rows backed by a published contact and source URL', () => {
    const rows = parseTsv(GHARBIA_VENUES_LEADS_TSV);
    expect(invalidVerifiedRows(rows, 14, [4, 5], [13])).toEqual([]);
  });

  it('keeps real-estate verified rows backed by a published phone and map/source URL', () => {
    expect(invalidVerifiedRows(GHARBIA_REAL_ESTATE_LEADS_ROWS, 9, [5], [6, 10])).toEqual([]);
  });

  it('does not promote known location/contact exceptions back to verified', () => {
    const travel = parseTsv(GHARBIA_TRAVEL_LEADS_TSV);
    const venues = parseTsv(GHARBIA_VENUES_LEADS_TSV);
    const statusOf = (rows: string[][], name: string) => rows.find((row) => row[0] === name)?.[14];
    expect(statusOf(travel, 'المركز الموحد لإصدار التأشيرات')).toBe('candidate');
    expect(statusOf(travel, 'الزهور للسياحــة')).toBe('candidate');
    expect(statusOf(travel, 'فلايت أرابيا حجز ارخص تذاكر طيران')).toBe('candidate');
    expect(statusOf(venues, 'مركز المؤتمرات - جامعة طنطا')).toBe('candidate');
  });
  it('keeps accommodation-only candidates out of the venues dataset', () => {
    const hospitality = parseTsv(GHARBIA_HOSPITALITY_LEADS_TSV);
    const venues = parseTsv(GHARBIA_VENUES_LEADS_TSV);
    for (const name of ['بيت شباب اولاد فضل', 'Aqua Tanta Group طنطا Families Only']) {
      expect(hospitality.some((row) => row[0] === name)).toBe(true);
      expect(venues.some((row) => row[0] === name)).toBe(false);
    }
  });

  it('keeps real-estate rows with only generic Google Maps URLs as candidates', () => {
    const names = [
      'اعمار كساب للمقاولات العامه والتوريدات',
      'شركة التوأم للمقــاولات العامـــه والتوريدات',
      'شركة أبناء الحج عمر خطاب للفراشة والانارة الحديثة',
      'شركه أبوزيد للمقاولات والتوريدات العموميه',
      'روتر ابو مكه',
      'شركة السحيتي للتسويق العقاري والمقاولات والتشطيبات',
      'شركة الصفطي للمقاولات العامة وأعمال التشطيبات',
      'شركه سمارت هوم للمقاولات والتشطيبات',
      'شركة المهندس للتكييف وفلاتر المياه',
      'الصفطي جروب للمقاولات الكهربيه والإضاءة الحديثه',
      'معرض ال عمران للانترلوك',
    ];
    for (const name of names) {
      expect(GHARBIA_REAL_ESTATE_LEADS_ROWS.find((row) => row[0] === name)?.[9]).toBe('candidate');
    }
  });

  it('merges the Anwar Al Madina ETAA record and Maps listing into one Senuta establishment', () => {
    const rows = parseTsv(GHARBIA_TRAVEL_LEADS_TSV);
    const anwarRows = rows.filter((row) => row[11]?.includes('ترخيص 2162'));
    expect(anwarRows).toHaveLength(1);
    expect(anwarRows[0]).toMatchObject({
      0: 'أنوار المدينة ترافيل (شركة أنوار المدينة للسياحة - السنطة)',
      1: 'مركز السنطة',
      2: 'وكالات سفر وسياحة + حج وعمرة',
      4: '01004076506',
      5: '+20 10 04429896',
      14: 'verified',
    });
  });

});
