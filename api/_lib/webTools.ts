/**
 * Collecting data from outside: fetch one page politely, and pull fields out of it.
 *
 * A fetched page is untrusted text. Nothing here sends page text to a model or runs anything in
 * it: the fields come from fixed patterns, each with the exact quote it matched, the page it came
 * from and the time it was seen. An instruction written inside a page is just more text that no
 * pattern matches, so it cannot do anything. A field no pattern found stays null; nothing is guessed.
 *
 * Politeness is enforced here, not requested: robots.txt is read and obeyed, each domain gets one
 * request at a time with a delay, and a 403, a 429 or a captcha page stops that domain for the rest
 * of the run instead of being retried.
 */
import { publicHostCheck, type HostCheck } from './skills.js';
import { fetchPinnedPublicHttp, fetchPinnedPublicHttps, resolvePublicHost } from './safeFetch.js';

export const USER_AGENT = 'AqarCode-CRM-Enrichment/1.0 (+owner-initiated, one page at a time)';
export const MAX_PAGE_BYTES = 400_000;
export const DOMAIN_DELAY_MS = 3000;

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------

export interface RobotsRules {
  allows: string[];
  disallows: string[];
}

export function parseRobots(text: string): RobotsRules {
  const rules: RobotsRules = { allows: [], disallows: [] };
  let applies = false;
  let sawGroup = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const split = line.indexOf(':');
    if (split < 1) continue;
    const field = line.slice(0, split).trim().toLowerCase();
    const value = line.slice(split + 1).trim();
    if (field === 'user-agent') {
      const agent = value.toLowerCase();
      if (!sawGroup || !applies) applies = agent === '*' || USER_AGENT.toLowerCase().includes(agent);
      else applies = applies || agent === '*';
      sawGroup = true;
    } else if (applies && field === 'disallow' && value) rules.disallows.push(value);
    else if (applies && field === 'allow' && value) rules.allows.push(value);
  }
  return rules;
}

function matchLength(rule: string, path: string): number {
  const pattern = rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  const anchored = pattern.endsWith('\\$') ? `^${pattern.slice(0, -2)}$` : `^${pattern}`;
  return new RegExp(anchored).test(path) ? rule.length : -1;
}

/** The longest matching rule wins; an Allow beats a Disallow of the same length. */
export function robotsAllows(rules: RobotsRules, path: string): { allowed: boolean; rule: string | null } {
  let best = { len: -1, allow: true, rule: null as string | null };
  for (const rule of rules.disallows) {
    const len = matchLength(rule, path);
    if (len > best.len) best = { len, allow: false, rule };
  }
  for (const rule of rules.allows) {
    const len = matchLength(rule, path);
    if (len >= best.len && len >= 0) best = { len, allow: true, rule };
  }
  return { allowed: best.allow, rule: best.rule };
}

// ---------------------------------------------------------------------------
// Polite fetching
// ---------------------------------------------------------------------------

export interface FetchSession {
  robots: Map<string, RobotsRules>;
  lastRequestAt: Map<string, number>;
  blocked: Map<string, string>;
  fetcher: typeof fetch;
  hostCheck: HostCheck;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  delayMs: number;
}

export function newSession(overrides: Partial<FetchSession> = {}): FetchSession {
  return {
    robots: new Map(),
    lastRequestAt: new Map(),
    blocked: new Map(),
    fetcher: fetch,
    hostCheck: publicHostCheck,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    delayMs: DOMAIN_DELAY_MS,
    ...overrides,
  };
}

export type PageResult =
  | { ok: true; url: string; status: number; text: string; html: string; observedAt: string }
  | { ok: false; url: string; reason: 'invalid_url' | 'not_public' | 'robots' | 'blocked' | 'http' | 'not_text' | 'network'; detail: string; status?: number };

class DestinationNotPublicError extends Error {
  constructor() {
    super('Destination host is not public.');
    this.name = 'DestinationNotPublicError';
  }
}

const CAPTCHA = /captcha|cf-chl|attention required|verify you are human|are you a robot|access denied/i;

async function fetchSessionUrl(
  session: FetchSession,
  url: URL,
  init: RequestInit,
  maxBytes: number,
): Promise<Response> {
  if (session.fetcher === fetch) {
    const resolution = await resolvePublicHost(url.hostname);
    if (!resolution.ok || (session.hostCheck !== publicHostCheck && !(await session.hostCheck(url.hostname)))) {
      throw new DestinationNotPublicError();
    }
    return url.protocol === 'https:'
      ? fetchPinnedPublicHttps(url, init, { resolution, timeoutMs: 8000, maxBytes })
      : fetchPinnedPublicHttp(url, init, { resolution, timeoutMs: 8000, maxBytes });
  }
  if (!(await session.hostCheck(url.hostname))) throw new Error('Destination host is not public.');
  return session.fetcher(url.toString(), { ...init, redirect: 'manual' });
}

async function politeWait(session: FetchSession, host: string) {
  const last = session.lastRequestAt.get(host);
  if (last !== undefined) {
    const wait = session.delayMs - (session.now() - last);
    if (wait > 0) await session.sleep(wait);
  }
  session.lastRequestAt.set(host, session.now());
}

async function rulesFor(session: FetchSession, origin: string, host: string): Promise<RobotsRules> {
  const cached = session.robots.get(host);
  if (cached) return cached;
  await politeWait(session, host);
  let rules: RobotsRules = { allows: [], disallows: [] };
  try {
    const robotsUrl = new URL('/robots.txt', origin);
    const response = await fetchSessionUrl(session, robotsUrl, {
      redirect: 'manual',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(6000),
    }, 100_000);
    if (response.ok) rules = parseRobots((await response.text()).slice(0, 100_000));
    // 401 and 403 on robots.txt mean the site does not want automated visits at all.
    else if (response.status === 401 || response.status === 403) rules = { allows: [], disallows: ['/'] };
  } catch {
    /* no robots.txt reachable: nothing forbids the page, the page fetch decides */
  }
  session.robots.set(host, rules);
  return rules;
}

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
};

export function readableText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    // One pass, so "&amp;nbsp;" stays the text "&nbsp;" instead of being unescaped twice into a space.
    .replace(/&(nbsp|amp|quot|#39);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

export async function fetchPage(rawUrl: string, session: FetchSession): Promise<PageResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, url: rawUrl, reason: 'invalid_url', detail: 'Not a valid address.' };
  }
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    parsed.username ||
    parsed.password ||
    (parsed.protocol === 'https:' && parsed.port && parsed.port !== '443') ||
    (parsed.protocol === 'http:' && parsed.port && parsed.port !== '80')
  ) {
    return { ok: false, url: rawUrl, reason: 'invalid_url', detail: 'Only standard-port public http and https addresses.' };
  }
  const host = parsed.hostname.toLowerCase();
  const stopped = session.blocked.get(host);
  if (stopped) return { ok: false, url: rawUrl, reason: 'blocked', detail: `Stopped for this run: ${stopped}` };
  const rules = await rulesFor(session, parsed.origin, host);
  const verdict = robotsAllows(rules, `${parsed.pathname}${parsed.search}`);
  if (!verdict.allowed) {
    return { ok: false, url: rawUrl, reason: 'robots', detail: `robots.txt disallows this page (rule: ${verdict.rule}).` };
  }
  await politeWait(session, host);
  let response: Response | undefined;
  let finalUrl = parsed;
  try {
    for (let hop = 0; hop <= 3; hop += 1) {
      response = await fetchSessionUrl(session, finalUrl, {
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,text/plain;q=0.8' },
        signal: AbortSignal.timeout(8000),
      }, MAX_PAGE_BYTES);
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get('location');
      if (!location || hop === 3) throw new Error('Too many or invalid redirects.');
      const redirected = new URL(location, finalUrl);
      if (
        (redirected.protocol !== 'https:' && redirected.protocol !== 'http:') ||
        redirected.username ||
        redirected.password ||
        (redirected.protocol === 'https:' && redirected.port && redirected.port !== '443') ||
        (redirected.protocol === 'http:' && redirected.port && redirected.port !== '80')
      ) throw new Error('Redirect target is not allowed.');
      const redirectedHost = redirected.hostname.toLowerCase();
      if (session.blocked.has(redirectedHost)) throw new Error('Redirect target is blocked for this run.');
      const redirectedRules = await rulesFor(session, redirected.origin, redirectedHost);
      if (!robotsAllows(redirectedRules, `${redirected.pathname}${redirected.search}`).allowed) {
        throw new Error('Redirect target robots.txt disallows this page.');
      }
      await politeWait(session, redirectedHost);
      finalUrl = redirected;
    }
  } catch (error) {
    if (error instanceof DestinationNotPublicError) {
      return { ok: false, url: rawUrl, reason: 'not_public', detail: 'The destination host is not public.' };
    }
    return { ok: false, url: rawUrl, reason: 'network', detail: 'The site did not answer safely in time.' };
  }
  if (!response) return { ok: false, url: rawUrl, reason: 'network', detail: 'The site did not return a response.' };
  const finalHost = finalUrl.hostname.toLowerCase();
  if (response.status === 403 || response.status === 429) {
    const why = `HTTP ${response.status}`;
    session.blocked.set(finalHost, why);
    return { ok: false, url: rawUrl, reason: 'blocked', status: response.status, detail: `${why}: not retried, this site is left alone for the rest of the run.` };
  }
  if (!response.ok) return { ok: false, url: rawUrl, reason: 'http', status: response.status, detail: `HTTP ${response.status}` };
  if (!/text\/|xhtml/i.test(response.headers.get('content-type') ?? '')) {
    return { ok: false, url: rawUrl, reason: 'not_text', detail: 'Not a text or HTML page.' };
  }
  const html = (await response.text()).slice(0, MAX_PAGE_BYTES);
  if (CAPTCHA.test(html.slice(0, 4000)) && readableText(html).length < 600) {
    session.blocked.set(finalHost, 'captcha or access challenge');
    return { ok: false, url: rawUrl, reason: 'blocked', status: response.status, detail: 'A captcha or access challenge: not retried.' };
  }
  return { ok: true, url: finalUrl.toString(), status: response.status, html, text: readableText(html), observedAt: new Date(session.now()).toISOString() };
}

// ---------------------------------------------------------------------------
// Field extraction: fixed patterns, exact quotes, nothing guessed
// ---------------------------------------------------------------------------

export interface FoundField {
  value: string;
  /** The exact text the value was read from. */
  quote: string;
  sourceUrl: string;
  observedAt: string;
}

export type EnrichmentFields = Partial<Record<
  'phone' | 'email' | 'facebook' | 'instagram' | 'twitter' | 'linkedin' | 'youtube' | 'tiktok' | 'online_booking' | 'booking_engine',
  FoundField
>>;

const ARABIC_DIGITS = /[\u0660-\u0669]/g;
const toLatin = (text: string) => text.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660));

const BOOKING_ENGINES: Array<{ name: string; pattern: RegExp }> = [
  { name: 'Booking.com', pattern: /booking\.com\/hotel\/[^\s"'<>]+/i },
  { name: 'Cloudbeds', pattern: /(?:hotels|app)\.cloudbeds\.com[^\s"'<>]*/i },
  { name: 'SiteMinder', pattern: /(?:book-directonline|siteminder)\.com[^\s"'<>]*/i },
  { name: 'Mews', pattern: /app\.mews\.com[^\s"'<>]*/i },
  { name: 'HotelRunner', pattern: /[a-z0-9-]+\.hotelrunner\.com[^\s"'<>]*/i },
  { name: 'Beds24', pattern: /beds24\.com[^\s"'<>]*/i },
  { name: 'SynXis', pattern: /synxis\.com[^\s"'<>]*/i },
  { name: 'Hotelogix', pattern: /hotelogix\.com[^\s"'<>]*/i },
  { name: 'Little Hotelier', pattern: /littlehotelier\.com[^\s"'<>]*/i },
  { name: 'Otelms', pattern: /otelms\.com[^\s"'<>]*/i },
  { name: 'Reservations by WuBook', pattern: /wubook\.net[^\s"'<>]*/i },
];

const SOCIAL: Array<{ key: keyof EnrichmentFields; pattern: RegExp }> = [
  { key: 'facebook', pattern: /https?:\/\/(?:www\.|m\.)?facebook\.com\/(?!sharer|share|plugins|tr\b|dialog)[A-Za-z0-9._\-/]+/i },
  { key: 'instagram', pattern: /https?:\/\/(?:www\.)?instagram\.com\/(?!p\/|explore)[A-Za-z0-9._]+/i },
  { key: 'twitter', pattern: /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/(?!intent|share)[A-Za-z0-9_]+/i },
  { key: 'linkedin', pattern: /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:company|in)\/[A-Za-z0-9._\-%]+/i },
  { key: 'youtube', pattern: /https?:\/\/(?:www\.)?youtube\.com\/(?:@|c\/|channel\/|user\/)[A-Za-z0-9._\-]+/i },
  { key: 'tiktok', pattern: /https?:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9._]+/i },
];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const PHONE_CANDIDATE = /\+?\d[\d\s().-]{7,17}\d/g;

/** An Egyptian mobile or landline in any grouping, returned in +20 form with the raw text it came from. */
export function findPhone(text: string): { value: string; raw: string; index: number } | null {
  for (const match of text.matchAll(PHONE_CANDIDATE)) {
    let digits = match[0].replace(/\D/g, '');
    if (digits.startsWith('0020')) digits = digits.slice(2);
    if (digits.startsWith('20') && digits.length >= 11) digits = `0${digits.slice(2)}`;
    const mobile = /^01[0125]\d{8}$/.test(digits);
    const landline = /^0(?:2|3|4\d|5\d|6\d|8\d|9\d)\d{7,8}$/.test(digits) && digits.length >= 9 && digits.length <= 10;
    if (mobile || landline) return { value: `+20${digits.slice(1)}`, raw: match[0], index: match.index ?? 0 };
  }
  return null;
}
const RESERVED_HANDLES = /^(accounts?|login|signup|sharer|share|plugins|dialog|policies|policy|privacy|help|about|legal|terms|explore|reel|reels|stories|p|tr|intent|home|search|hashtag)$/i;
const SOCIAL_HOSTS = /(^|\.)(facebook|instagram|twitter|x|linkedin|youtube|tiktok|wa|t)\.(com|me)$/i;
const PLACEHOLDER_EMAIL = /@(email|example|domain|yourdomain|yourcompany|test|mail|sentry|wixpress)\.(com|org|net|io)$|^(name|user|your|youremail|email|example|test)@/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)$/i;

function quoteAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 30);
  return text.slice(start, Math.min(text.length, index + length + 30)).replace(/\s+/g, ' ').trim();
}

/** Pull the fields a page actually states. `pages` are fetched results for the same site. */
export function extractCompanyFields(pages: Array<Extract<PageResult, { ok: true }>>): EnrichmentFields {
  const out: EnrichmentFields = {};
  for (const page of pages) {
    const source = { sourceUrl: page.url, observedAt: page.observedAt };
    const text = toLatin(page.text);
    if (!out.phone) {
      const tel = /href=["']tel:([^"']+)["']/i.exec(page.html);
      const fromTel = tel ? findPhone(toLatin(decodeURIComponent(tel[1]))) : null;
      const fromText = fromTel ? null : findPhone(text);
      if (tel && fromTel) out.phone = { value: fromTel.value, quote: `tel:${tel[1]}`, ...source };
      else if (fromText) out.phone = { value: fromText.value, quote: quoteAround(text, fromText.index, fromText.raw.length), ...source };
    }
    if (!out.email) {
      const usable = (address: string) => !IMAGE_EXT.test(address) && !PLACEHOLDER_EMAIL.test(address);
      for (const mailto of page.html.matchAll(/href=["']mailto:([^"'?]+)/gi)) {
        const hit = EMAIL.exec(mailto[1]);
        if (hit && usable(hit[0])) {
          out.email = { value: hit[0].toLowerCase(), quote: `mailto:${mailto[1]}`, ...source };
          break;
        }
      }
      if (!out.email) {
        for (const hit of text.matchAll(new RegExp(EMAIL.source, 'g'))) {
          if (!usable(hit[0])) continue;
          out.email = { value: hit[0].toLowerCase(), quote: quoteAround(text, hit.index ?? 0, hit[0].length), ...source };
          break;
        }
      }
    }
    for (const { key, pattern } of SOCIAL) {
      if (out[key]) continue;
      for (const hit of page.html.matchAll(new RegExp(pattern.source, 'gi'))) {
        const handle = hit[0].replace(/[/.]+$/, '').split('/').filter(Boolean).slice(2)[0]?.replace(/^@/, '') ?? '';
        if (RESERVED_HANDLES.test(handle)) continue;
        out[key] = { value: hit[0].replace(/[/.]+$/, ''), quote: hit[0], ...source };
        break;
      }
    }
    if (!out.booking_engine) {
      for (const engine of BOOKING_ENGINES) {
        const hit = engine.pattern.exec(page.html);
        if (hit) {
          out.booking_engine = { value: engine.name, quote: hit[0].slice(0, 160), ...source };
          out.online_booking = { value: 'yes', quote: hit[0].slice(0, 160), ...source };
          break;
        }
      }
    }
    if (!out.online_booking) {
      // A form or link whose own words say "book now" / "check availability" is the page stating it.
      const hit = /(book now|check availability|reserve now|احجز الآن|احجز الان|تحقق من التوفر|احجز غرفتك)/i.exec(text);
      if (hit) out.online_booking = { value: 'yes', quote: quoteAround(text, hit.index, hit[0].length), ...source };
    }
  }
  return out;
}

export function siteCandidates(website: string): string[] {
  let base: URL;
  try {
    base = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return [];
  }
  const root = `${base.origin}${base.pathname === '/' ? '' : base.pathname}`;
  return [...new Set([root || base.origin, `${base.origin}/contact`, `${base.origin}/contact-us`, `${base.origin}/اتصل-بنا`])];
}

/** Fetch a company's site (home page first, then a contact page) and read what it states. */
export async function enrichFromWebsite(
  website: string,
  session: FetchSession,
  options: { maxPages?: number } = {},
): Promise<{ fields: EnrichmentFields; pages: Array<{ url: string; ok: boolean; detail?: string }> }> {
  const pages: Array<Extract<PageResult, { ok: true }>> = [];
  try {
    const host = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname;
    if (SOCIAL_HOSTS.test(host)) {
      return { fields: {}, pages: [{ url: website, ok: false, detail: 'This is a social-media page, not the company website, so it is not read.' }] };
    }
  } catch {
    /* siteCandidates returns nothing for an unparseable address */
  }
  const log: Array<{ url: string; ok: boolean; detail?: string }> = [];
  for (const url of siteCandidates(website).slice(0, options.maxPages ?? 2)) {
    const page = await fetchPage(url, session);
    log.push(page.ok ? { url: page.url, ok: true } : { url, ok: false, detail: page.detail });
    if (page.ok) pages.push(page);
    // A robots refusal or a block on the first page means leave the site alone entirely.
    if (!page.ok && (page.reason === 'robots' || page.reason === 'blocked' || page.reason === 'not_public')) break;
  }
  return { fields: extractCompanyFields(pages), pages: log };
}
