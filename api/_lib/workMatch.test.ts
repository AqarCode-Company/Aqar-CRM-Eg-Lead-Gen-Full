import { describe, expect, test } from 'bun:test';
import { matchedSkills, rankPosts, redFlags, scorePost, type JobPost, type Skill } from './workMatch.js';

const skills: Skill[] = [
  { name: 'Next.js', aliases: ['next.js', 'nextjs'], weight: 3 },
  { name: 'ASP.NET', aliases: ['asp.net', 'dotnet', '.net 8'], weight: 3 },
  { name: 'PostgreSQL', aliases: ['postgresql', 'postgres'], weight: 2 },
  { name: 'Arabic RTL', aliases: ['rtl', 'عربي'], weight: 2 },
  { name: 'SEO', aliases: ['seo', 'سيو'], weight: 1 },
];

const post = (over: Partial<JobPost> = {}): JobPost => ({
  id: 'p1',
  title: 'Build a property portal',
  body: 'We need a Next.js front end over an ASP.NET API with PostgreSQL, Arabic RTL required, SEO basics expected.',
  ...over,
});

describe('work matching', () => {
  test('finds skills by any alias, once each', () => {
    expect(matchedSkills(post(), skills).sort()).toEqual(['ASP.NET', 'Arabic RTL', 'Next.js', 'PostgreSQL', 'SEO']);
  });

  test('matches Arabic spellings of the same skill', () => {
    const arabic = post({ body: 'موقع عقاري بالعربي مع سيو' });
    expect(matchedSkills(arabic, skills)).toContain('Arabic RTL');
    expect(matchedSkills(arabic, skills)).toContain('SEO');
  });

  test('a full fit is a take', () => {
    const result = scorePost(post(), skills);
    expect(result.score).toBe(100);
    expect(result.missingCore).toEqual([]);
    expect(result.verdict).toBe('take');
  });

  test('a partial fit asks rather than passes', () => {
    const result = scorePost(post({ body: 'Next.js work, no backend needed.' }), skills);
    // Next.js is 3 of the profile's 11 weight.
    expect(result.score).toBe(27);
    expect(result.missingCore).toEqual(['ASP.NET']);
    expect(result.verdict).toBe('ask');
  });

  test('no fit at all is a pass', () => {
    expect(scorePost(post({ title: 'Wordpress landing page', body: 'Elementor only.' }), skills).verdict).toBe('pass');
  });

  test('an unpaid post is a pass however well it fits', () => {
    const result = scorePost(post({ body: 'Next.js and ASP.NET and PostgreSQL, unpaid internship.' }), skills);
    expect(result.score).toBeGreaterThan(60);
    expect(result.redFlags[0]).toMatchObject({ kind: 'red-flag', code: 'unpaid' });
    expect(result.verdict).toBe('pass');
  });

  test('names each red flag it finds, with the reason', () => {
    const flags = redFlags(post({ body: 'Send a passport copy and we will pay outside the platform.' }));
    const codes = flags.map((flag) => (flag.kind === 'red-flag' ? flag.code : ''));
    expect(codes).toContain('personal-data');
    expect(codes).toContain('off-platform');
  });

  test('ranks best first and breaks a tie on the fewest missing core skills', () => {
    const ranked = rankPosts(
      [
        post({ id: 'a', body: 'Next.js only.' }),
        post({ id: 'b', body: 'Next.js and ASP.NET, no database.' }),
        post({ id: 'c', body: 'Next.js, ASP.NET, PostgreSQL, RTL, SEO.' }),
      ],
      skills,
    );
    expect(ranked.map((match) => match.jobId)).toEqual(['c', 'b', 'a']);
    expect(ranked[0]?.score).toBe(100);
  });

  test('an empty profile does not divide by zero', () => {
    const result = scorePost(post(), []);
    expect(result.score).toBe(0);
    expect(result.verdict).toBe('pass');
  });
});
