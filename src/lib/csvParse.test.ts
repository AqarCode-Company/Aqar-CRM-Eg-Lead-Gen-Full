import { describe, expect, it } from 'vitest';
import { parseCsvOffMainThread } from './csvParse';

describe('csv parsing', () => {
  it('parses a headed sheet into rows', async () => {
    const result = await parseCsvOffMainThread('name,city\nAcme,Cairo\nBeta,Giza\n', {
      header: true,
      skipEmptyLines: true,
    });
    expect(result.fields).toEqual(['name', 'city']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ name: 'Acme', city: 'Cairo' });
  });

  it('drops empty lines when asked', async () => {
    const result = await parseCsvOffMainThread('a,b\n1,2\n\n\n3,4\n', {
      header: true,
      skipEmptyLines: true,
    });
    expect(result.rows).toHaveLength(2);
  });

  it('rejects an already-aborted parse before starting worker work', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(parseCsvOffMainThread('a,b\\n1,2', {
      header: true,
      skipEmptyLines: true,
    }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('guesses the delimiter for a pasted table', async () => {
    const result = await parseCsvOffMainThread('a\tb\n1\t2\n', {
      header: true,
      skipEmptyLines: 'greedy',
      delimitersToGuess: ['\t', ',', ';', '|'],
    });
    expect(result.fields).toEqual(['a', 'b']);
    expect(result.rows[0]).toMatchObject({ a: '1', b: '2' });
  });

  it('keeps Arabic column names intact', async () => {
    const result = await parseCsvOffMainThread('الاسم,المدينة\nشركة,القاهرة\n', {
      header: true,
      skipEmptyLines: true,
    });
    expect(result.fields).toEqual(['الاسم', 'المدينة']);
    expect(result.rows[0]).toMatchObject({ الاسم: 'شركة', المدينة: 'القاهرة' });
  });
});
