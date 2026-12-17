import { describe, expect, it } from 'vitest';
import { DEFAULT_SKILLS, parseSkills, validateSkills } from './workMatching';

describe('parseSkills', () => {
  it('falls back to the starting profile when nothing is stored', () => {
    expect(parseSkills(undefined)).toEqual([...DEFAULT_SKILLS]);
    expect(parseSkills([])).toEqual([...DEFAULT_SKILLS]);
  });

  it('reads a stored profile, giving every skill at least its own name as an alias', () => {
    const skills = parseSkills([
      { name: 'Next.js', aliases: ['nextjs'], weight: 3 },
      { name: 'Tailwind', weight: 2 },
    ]);
    expect(skills).toEqual([
      { name: 'Next.js', aliases: ['nextjs'], weight: 3 },
      { name: 'Tailwind', aliases: ['tailwind'], weight: 2 },
    ]);
  });

  it('drops an entry with no name and repairs a weight outside 1-3', () => {
    const skills = parseSkills([{ name: '', weight: 3 }, { name: 'SQL', weight: 9 }]);
    expect(skills).toEqual([{ name: 'SQL', aliases: ['sql'], weight: 2 }]);
  });
});

describe('validateSkills', () => {
  it('takes a well formed profile', () => {
    const result = validateSkills([{ name: 'React', aliases: ['React', 'رياكت'], weight: 3 }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value[0].aliases).toEqual(['react', 'رياكت']);
  });

  it('refuses something that is not a list', () => {
    const result = validateSkills({ name: 'React' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('SKILLS_SHAPE');
  });

  it('refuses a skill with no usable name, and a weight it does not understand', () => {
    const short = validateSkills([{ name: 'x', weight: 3 }]);
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.code).toBe('SKILL_NAME');

    const weight = validateSkills([{ name: 'React', weight: 5 }]);
    expect(weight.ok).toBe(false);
    if (!weight.ok) expect(weight.code).toBe('SKILL_WEIGHT');
  });

  it('refuses a profile bigger than sixty skills', () => {
    const many = Array.from({ length: 61 }, (_, index) => ({ name: `skill ${index}`, weight: 2 }));
    const result = validateSkills(many);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('SKILLS_TOO_MANY');
  });

  it('accepts an empty profile, which is a decision to score nothing', () => {
    const result = validateSkills([]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual([]);
  });
});
