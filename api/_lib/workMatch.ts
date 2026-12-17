/**
 * Matching work to the skills he actually has.
 *
 * There is no job feed behind this on purpose: scraping freelance platforms breaks their terms
 * and gets an account banned, so the input is a post he pasted or an import he made, and the
 * job here is the judgement — does this fit, why, and what would disqualify it.
 *
 * Pure: text in, a score and its reasons out, so the ranking is testable without a database.
 */

export type Skill = {
  /** The name shown to him, in the language he reads. */
  name: string;
  /** Every spelling that should count as this skill, lower case. */
  aliases: readonly string[];
  /** How much a hit on this skill is worth. 3 is core work, 1 is a nice extra. */
  weight: 1 | 2 | 3;
};

export type JobPost = {
  id: string;
  title: string;
  body: string;
  /** Optional: the platform's own budget line, free text. */
  budget?: string | null;
};

export type MatchReason =
  | { kind: 'skill'; skill: string; weight: number }
  | { kind: 'red-flag'; code: RedFlagCode; detail: string };

export type RedFlagCode =
  | 'unpaid'
  | 'equity-only'
  | 'test-task-unpaid'
  | 'unrealistic-scope'
  | 'personal-data'
  | 'off-platform';

export type Match = {
  jobId: string;
  score: number;
  matched: string[];
  missingCore: string[];
  redFlags: MatchReason[];
  verdict: 'take' | 'ask' | 'pass';
};

/** Phrases that mean the work is not paid, or is paid in something that is not money. */
const RED_FLAGS: readonly { code: RedFlagCode; patterns: readonly RegExp[]; detail: string }[] = [
  { code: 'unpaid', patterns: [/unpaid/i, /بدون مقابل/, /تطوع/, /مجانا/], detail: 'العمل مش مدفوع' },
  { code: 'equity-only', patterns: [/equity only/i, /أسهم فقط/, /مقابل حصة/], detail: 'المقابل حصة مش فلوس' },
  { code: 'test-task-unpaid', patterns: [/unpaid test/i, /test task.{0,20}unpaid/i, /تاسك تجريبي مجاني/], detail: 'تاسك تجريبي من غير مقابل' },
  { code: 'unrealistic-scope', patterns: [/\bwithin (a|one) week\b.{0,40}(platform|portal)/i, /كامل المنصة في أسبوع/], detail: 'النطاق أكبر من الوقت' },
  { code: 'personal-data', patterns: [/passport copy/i, /بطاقة الرقم القومي/, /بيانات البطاقة/], detail: 'بيطلب بيانات شخصية' },
  { code: 'off-platform', patterns: [/whatsapp only/i, /تواصل واتساب فقط/, /pay outside/i, /خارج المنصة/], detail: 'بيطلب الخروج عن المنصة' },
];

const normalize = (text: string): string => text.toLowerCase().replace(/[إأآ]/g, 'ا').replace(/\s+/g, ' ');

/** Which skills a post hits, by alias, once each. */
export function matchedSkills(post: JobPost, skills: readonly Skill[]): string[] {
  const haystack = normalize(`${post.title} ${post.body}`);
  const hits: string[] = [];
  for (const skill of skills) {
    if (skill.aliases.some((alias) => haystack.includes(normalize(alias)))) hits.push(skill.name);
  }
  return hits;
}

/** Every red flag in a post, with the phrase that raised it. */
export function redFlags(post: JobPost): MatchReason[] {
  const haystack = normalize(`${post.title} ${post.body}`);
  const found: MatchReason[] = [];
  for (const flag of RED_FLAGS) {
    const hit = flag.patterns.find((pattern) => pattern.test(haystack));
    if (hit) found.push({ kind: 'red-flag', code: flag.code, detail: flag.detail });
  }
  return found;
}

/**
 * Score one post out of 100 and decide what to do with it.
 *
 * The score is the share of the profile's total weight the post covers, so a post that hits
 * every core skill scores 100 and one that hits a single extra scores a few points. A post
 * with a red flag is a pass whatever it scores: a perfect technical fit that is not paid is
 * still not work.
 */
export function scorePost(post: JobPost, skills: readonly Skill[]): Match {
  const totalWeight = skills.reduce((sum, skill) => sum + skill.weight, 0) || 1;
  const hits = matchedSkills(post, skills);
  const hitWeight = skills
    .filter((skill) => hits.includes(skill.name))
    .reduce((sum, skill) => sum + skill.weight, 0);

  const coreSkills = skills.filter((skill) => skill.weight === 3).map((skill) => skill.name);
  const missingCore = coreSkills.filter((skill) => !hits.includes(skill));
  const flags = redFlags(post);
  const score = Math.round((hitWeight / totalWeight) * 100);

  // Hitting one core skill and missing another is a conversation, not a no: the post is in his
  // line of work, and what is missing is a question he can ask in one message.
  const hitsCore = skills.some((skill) => skill.weight === 3 && hits.includes(skill.name));
  const verdict: Match['verdict'] =
    flags.length > 0
      ? 'pass'
      : score >= 60 && missingCore.length === 0
        ? 'take'
        : hitsCore || score >= 30
          ? 'ask'
          : 'pass';

  return { jobId: post.id, score, matched: hits, missingCore, redFlags: flags, verdict };
}

/** Best first, then by the fewest missing core skills, so a tie is broken by fit. */
export function rankPosts(posts: readonly JobPost[], skills: readonly Skill[]): Match[] {
  return posts
    .map((post) => scorePost(post, skills))
    .sort((a, b) => b.score - a.score || a.missingCore.length - b.missingCore.length || a.jobId.localeCompare(b.jobId));
}
