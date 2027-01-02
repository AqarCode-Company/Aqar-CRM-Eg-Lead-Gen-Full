/**
 * A quick look at a client's own website: does it open, is it safe, does it work on a phone, and can
 * a guest book or reach the owner from it (BR-75).
 *
 * Nothing is stored and nothing runs from the page. The page is untrusted text read by fixed patterns,
 * so an instruction written in it is just more text. The address comes from the client's record, and
 * every hop of a redirect is checked against private and internal addresses before it is requested,
 * so a record cannot be used to reach the server's own network.
 */
import { publicHostCheck, type HostCheck } from './skills.js';
import { fetchPinnedPublicHttp, fetchPinnedPublicHttps, resolvePublicHost } from './safeFetch.js';

export const CHECK_USER_AGENT = 'AqarCode-CRM-SiteCheck/1.0 (+owner-initiated, one page)';
const MAX_CHECK_BYTES = 600_000;
const MAX_HOPS = 4;
const TIMEOUT_MS = 10_000;

export type CheckArea = 'errors' | 'design' | 'sales';

/** One finding. `ok: null` means it could not be told from the page. */
export interface SiteFinding {
  key: string;
  area: CheckArea;
  ok: boolean | null;
  /** A short fact behind the finding, such as the year found or the load time. */
  detail?: string;
}

export interface SiteCheck {
  url: string;
  finalUrl: string | null;
  checkedAt: string;
  reachable: boolean;
  status: number | null;
  loadMs: number | null;
  /** Out of 100: the share of design and safety checks the page passes. */
  score: number;
  findings: SiteFinding[];
  /** What failed and could be fixed for the client, in order of what matters most to a booking. */
  fixes: string[];
  error?: 'invalid_url' | 'not_public' | 'network' | 'http' | 'not_html' | 'too_many_redirects';
}

export interface CheckOptions {
  fetcher?: typeof fetch;
  hostCheck?: HostCheck;
  now?: () => number;
}

interface Fetched {
  ok: true;
  finalUrl: string;
  status: number;
  html: string;
  loadMs: number;
  redirectedToHttps: boolean;
}

type FetchFailure = { ok: false; error: NonNullable<SiteCheck['error']>; status?: number; finalUrl?: string };

/** The address as typed in a record: "eskaleh.net" is read as http, as a browser would. */
export function normaliseSiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return (await response.text()).slice(0, MAX_CHECK_BYTES);
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  while (bytes < MAX_CHECK_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text.slice(0, MAX_CHECK_BYTES);
}

export async function fetchForCheck(url: string, options: CheckOptions = {}): Promise<Fetched | FetchFailure> {
  const fetcher = options.fetcher ?? fetch;
  const hostCheck = options.hostCheck ?? publicHostCheck;
  const now = options.now ?? Date.now;
  const started = now();
  const startedHttps = url.startsWith('https:');
  let current = url;
  for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return { ok: false, error: 'invalid_url' };
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.username || parsed.password) {
      return { ok: false, error: 'invalid_url' };
    }
    if ((parsed.protocol === 'https:' && parsed.port && parsed.port !== '443') || (parsed.protocol === 'http:' && parsed.port && parsed.port !== '80')) return { ok: false, error: 'not_public' };
    let response: Response;
    try {
      const requestInit: RequestInit = {
        redirect: 'manual',
        headers: { 'User-Agent': CHECK_USER_AGENT, Accept: 'text/html,application/xhtml+xml;q=0.9' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      };
      if (fetcher === fetch) {
        const resolution = await resolvePublicHost(parsed.hostname.toLowerCase());
        if (!resolution.ok || (hostCheck !== publicHostCheck && !(await hostCheck(parsed.hostname.toLowerCase())))) {
          return { ok: false, error: 'not_public' };
        }
        response = parsed.protocol === 'https:'
          ? await fetchPinnedPublicHttps(parsed, requestInit, { resolution, timeoutMs: TIMEOUT_MS, maxBytes: 2_000_000 })
          : await fetchPinnedPublicHttp(parsed, requestInit, { resolution, timeoutMs: TIMEOUT_MS, maxBytes: 2_000_000 });
      } else {
        if (!(await hostCheck(parsed.hostname.toLowerCase()))) return { ok: false, error: 'not_public' };
        response = await fetcher(parsed.toString(), requestInit);
      }
    } catch {
      return { ok: false, error: 'network', finalUrl: parsed.toString() };
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { ok: false, error: 'http', status: response.status, finalUrl: parsed.toString() };
      current = new URL(location, parsed).toString();
      continue;
    }
    if (!response.ok) return { ok: false, error: 'http', status: response.status, finalUrl: parsed.toString() };
    if (!/text\/html|xhtml/i.test(response.headers.get('content-type') ?? '')) {
      return { ok: false, error: 'not_html', status: response.status, finalUrl: parsed.toString() };
    }
    const html = await readCapped(response);
    return {
      ok: true,
      finalUrl: parsed.toString(),
      status: response.status,
      html,
      loadMs: Math.max(0, Math.round(now() - started)),
      redirectedToHttps: !startedHttps && parsed.protocol === 'https:',
    };
  }
  return { ok: false, error: 'too_many_redirects' };
}

const BOOKING_ENGINES =
  /synxis|travelclick|ihotelier|cloudbeds|siteminder|thebookingbutton|hotelrunner|simplebooking|bookassist|profitroom|mews\.com|webrezpro|booking-engine|bookingengine|reservations?\.(?:[a-z0-9-]+\.)+[a-z]+|be\.synxis|direct-book|hotels\.cloudbeds|secure\.[a-z0-9-]+\.com\/(?:booking|reserv)/i;
const BOOK_WORDS = /\b(book now|book your stay|check availability|reserve now)\b|احجز الآن|احجز دلوقتي|احجز الان|تحقق من التوفر/i;
const OTA_ONLY = /booking\.com\/hotel|expedia\.[a-z.]+\/|agoda\.com\/|tripadvisor\.[a-z.]+\/Hotel_Review/i;

function attr(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? (match[2] ?? match[3] ?? match[4] ?? '') : null;
}

function metaContent(html: string, key: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = (attr(tag, 'name') ?? attr(tag, 'property') ?? '').toLowerCase();
    if (name === key) return attr(tag, 'content');
  }
  return null;
}

/** The latest year written next to a copyright mark, the common sign of when a site was last touched. */
export function copyrightYear(text: string): number | null {
  const years = [...text.matchAll(/(?:©|&copy;|copyright|حقوق)[^0-9]{0,40}((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)]
    .flatMap((match) => [match[1], match[2]])
    .filter((year): year is string => Boolean(year))
    .map(Number);
  return years.length ? Math.max(...years) : null;
}

/**
 * The page without the inside of its script elements, so Arabic in a tracking snippet does not count as
 * Arabic content. Only used to answer yes or no, never shown or stored, so it is a plain scan.
 */
export function outsideScripts(html: string): string {
  const lower = html.toLowerCase();
  let kept = '';
  let at = 0;
  while (at < html.length) {
    const open = lower.indexOf('<script', at);
    if (open === -1) break;
    kept += html.slice(at, open);
    const close = lower.indexOf('</script', open);
    if (close === -1) return kept;
    const end = lower.indexOf('>', close);
    at = end === -1 ? html.length : end + 1;
  }
  return kept + html.slice(at);
}

/** Reads one page. Pure, so it is tested on fixtures and never needs the network. */
export function assessHtml(
  html: string,
  context: { finalUrl: string; loadMs: number | null; redirectedToHttps: boolean; year: number },
): SiteFinding[] {
  const head = html.slice(0, 60_000);
  const findings: SiteFinding[] = [];
  const add = (key: string, area: CheckArea, ok: boolean | null, detail?: string) =>
    findings.push(detail === undefined ? { key, area, ok } : { key, area, ok, detail });
  const https = context.finalUrl.startsWith('https:');

  add('https', 'errors', https);
  const insecureAssets = https ? (html.match(/\b(?:src|href)\s*=\s*["']http:\/\/[^"']+\.(?:js|css|png|jpe?g|gif|webp|svg)/gi) ?? []).length : 0;
  add('mixedContent', 'errors', insecureAssets === 0, insecureAssets ? String(insecureAssets) : undefined);
  if (context.loadMs !== null) add('speed', 'errors', context.loadMs <= 3000, `${context.loadMs}`);

  const title = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  add('title', 'errors', title.length >= 10 && title.length <= 70, title ? String(title.length) : undefined);
  add('description', 'errors', Boolean(metaContent(head, 'description')?.trim()));
  const imgs = html.match(/<img\b[^>]*>/gi) ?? [];
  const noAlt = imgs.filter((tag) => !(attr(tag, 'alt') ?? '').trim()).length;
  add('imageAlt', 'errors', imgs.length === 0 ? null : noAlt / imgs.length <= 0.2, imgs.length ? `${noAlt}/${imgs.length}` : undefined);

  const viewport = metaContent(head, 'viewport') ?? '';
  add('mobile', 'design', /width\s*=\s*device-width/i.test(viewport));
  const year = copyrightYear(html);
  add('fresh', 'design', year === null ? null : year >= context.year - 1, year ? String(year) : undefined);
  const jquery = html.match(/jquery[.-]?(\d)\.(\d+)/i);
  const oldTech = /\.swf\b|<frameset|<marquee|<font\b/i.test(html) || (jquery !== null && Number(jquery[1]) < 2);
  add('modernCode', 'design', !oldTech, jquery ? `jQuery ${jquery[1]}.${jquery[2]}` : undefined);
  add('arabic', 'design', /[\u0600-\u06FF]{3,}/.test(outsideScripts(html)));
  add('socialPreview', 'design', Boolean(metaContent(head, 'og:image')));
  add('structuredData', 'design', /"@type"\s*:\s*"(?:Hotel|LodgingBusiness|Resort|Hostel|BedAndBreakfast|Campground|EventVenue|LocalBusiness)"/i.test(html));

  // A "Book now" that sends the guest to Booking.com is not the place's own booking (seen on real pages).
  const bookingEngine = BOOKING_ENGINES.test(html);
  const sendsToOta = OTA_ONLY.test(html);
  add('booking', 'sales', bookingEngine || (BOOK_WORDS.test(html) && !sendsToOta), bookingEngine ? 'engine' : undefined);
  add('otaOnly', 'sales', !(sendsToOta && !bookingEngine));
  // A WhatsApp "share this page" link reaches nobody; only a link with the owner's number counts.
  add('whatsapp', 'sales', /wa\.me\/\+?\d{6,}|(?:api\.whatsapp\.com\/send|whatsapp:\/\/send)\?[^"'<>]*phone=\+?\d{6,}/i.test(html));
  add('phoneLink', 'sales', /href\s*=\s*["']tel:/i.test(html));
  add('map', 'sales', /google\.[a-z.]+\/maps|maps\.google\.|goo\.gl\/maps|maps\.app\.goo\.gl/i.test(html));
  return findings;
}

/** What to offer first: what stops a booking, then what looks old, then what helps search. */
const FIX_ORDER = [
  'reachable', 'booking', 'otaOnly', 'mobile', 'https', 'whatsapp', 'speed', 'fresh', 'modernCode', 'mixedContent',
  'arabic', 'phoneLink', 'map', 'title', 'description', 'structuredData', 'socialPreview', 'imageAlt',
];

export function scoreFindings(findings: SiteFinding[]): { score: number; fixes: string[] } {
  const judged = findings.filter((finding) => finding.area !== 'sales' && finding.ok !== null);
  const passed = judged.filter((finding) => finding.ok).length;
  const score = judged.length ? Math.round((passed / judged.length) * 100) : 0;
  const failed = new Set(findings.filter((finding) => finding.ok === false).map((finding) => finding.key));
  return { score, fixes: FIX_ORDER.filter((key) => failed.has(key)) };
}

export async function checkWebsite(raw: string, options: CheckOptions = {}): Promise<SiteCheck> {
  const now = options.now ?? Date.now;
  const checkedAt = new Date(now()).toISOString();
  const url = normaliseSiteUrl(raw);
  if (!url) {
    return { url: raw, finalUrl: null, checkedAt, reachable: false, status: null, loadMs: null, score: 0, findings: [], fixes: ['reachable'], error: 'invalid_url' };
  }
  const fetched = await fetchForCheck(url, options);
  if (!fetched.ok) {
    return {
      url,
      finalUrl: fetched.finalUrl ?? null,
      checkedAt,
      reachable: false,
      status: fetched.status ?? null,
      loadMs: null,
      score: 0,
      findings: [{ key: 'reachable', area: 'errors', ok: false, detail: fetched.status ? String(fetched.status) : fetched.error }],
      fixes: fetched.error === 'not_public' || fetched.error === 'invalid_url' ? [] : ['reachable'],
      error: fetched.error,
    };
  }
  const findings: SiteFinding[] = [
    { key: 'reachable', area: 'errors', ok: true, detail: String(fetched.status) },
    ...assessHtml(fetched.html, {
      finalUrl: fetched.finalUrl,
      loadMs: fetched.loadMs,
      redirectedToHttps: fetched.redirectedToHttps,
      year: new Date(now()).getUTCFullYear(),
    }),
  ];
  const { score, fixes } = scoreFindings(findings);
  return { url, finalUrl: fetched.finalUrl, checkedAt, reachable: true, status: fetched.status, loadMs: fetched.loadMs, score, findings, fixes };
}

/**
 * POST /api/db/website-check {companyId}: checks the website on the client's record. The address is
 * read from the record in the caller's workspace, never taken from the request, so the action cannot
 * be pointed at an address of the caller's choosing.
 */
export async function websiteCheckAction(
  user: { uid: string },
  body: unknown,
  deps: { query: (text: string, values: unknown[]) => Promise<{ rows: Array<{ website: string | null }> }> } & CheckOptions,
): Promise<{ status: number; body: unknown }> {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const companyId = typeof record.companyId === 'string' ? record.companyId.trim() : '';
  if (!companyId) return { status: 400, body: { code: 'no_company', error: 'Which company?' } };
  const found = await deps.query(
    'select website from crm.companies where workspace_id = $1 and id = $2 and is_deleted = false',
    [user.uid, companyId],
  );
  const row = found.rows[0];
  if (!row) return { status: 404, body: { code: 'not_found', error: 'No such company.' } };
  if (!row.website?.trim()) return { status: 409, body: { code: 'no_website', error: 'This client has no website on its record.' } };
  return { status: 200, body: await checkWebsite(row.website, deps) };
}
