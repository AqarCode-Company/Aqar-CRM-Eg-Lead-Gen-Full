import { describe, expect, it, vi } from 'vitest';
import { assessHtml, checkWebsite, copyrightYear, normaliseSiteUrl, outsideScripts, scoreFindings, websiteCheckAction } from './websiteCheck';

const MODERN = `<!doctype html><html lang="ar" dir="rtl"><head>
<title>فندق النيل الأزرق | أسوان</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="فندق على النيل في أسوان">
<meta property="og:image" content="https://hotel.example/cover.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Hotel","name":"النيل"}</script>
</head><body><h1>أهلاً بيك في فندق النيل</h1>
<img src="/a.jpg" alt="الغرفة"><a href="https://hotels.cloudbeds.com/reservation/abc">احجز الآن</a>
<a href="https://wa.me/201000000000">واتساب</a><a href="tel:+20971234567">اتصل</a>
<iframe src="https://www.google.com/maps/embed?pb=1"></iframe>
<footer>© 2026 فندق النيل</footer></body></html>`;

const OLD = `<html><head><title>Hotel</title><script src="/js/jquery-1.7.2.min.js"></script></head>
<body><font face="Arial">Welcome</font><img src="http://hotel.example/a.jpg"><img src="b.jpg">
<a href="https://www.booking.com/hotel/eg/old.html">Book on Booking.com</a>
<p>Copyright 2014 Old Hotel</p></body></html>`;

const context = { finalUrl: 'https://hotel.example/', loadMs: 900, redirectedToHttps: false, year: 2026 };
const byKey = (findings: ReturnType<typeof assessHtml>) => Object.fromEntries(findings.map((f) => [f.key, f.ok]));

describe('reading a client website', () => {
  it('passes a modern hotel page on every check', () => {
    const findings = assessHtml(MODERN, context);
    expect(findings.filter((f) => f.ok === false)).toEqual([]);
    expect(scoreFindings(findings)).toEqual({ score: 100, fixes: [] });
  });

  it('names what an old page lacks, its own booking first', () => {
    const findings = assessHtml(OLD, { ...context, finalUrl: 'http://hotel.example/', loadMs: 5200 });
    const ok = byKey(findings);
    expect(ok).toMatchObject({
      https: false, speed: false, title: false, description: false, mobile: false, fresh: false,
      modernCode: false, arabic: false, booking: false, otaOnly: false, whatsapp: false, phoneLink: false,
    });
    const { score, fixes } = scoreFindings(findings);
    expect(score).toBeLessThan(30);
    expect(fixes.slice(0, 5)).toEqual(['booking', 'otaOnly', 'mobile', 'https', 'whatsapp']);
  });

  it('does not count a Book now that goes to Booking.com as direct booking', () => {
    const page = '<a href="https://www.booking.com/hotel/eg/bedcoin.html">Book now</a>';
    expect(byKey(assessHtml(page, context))).toMatchObject({ booking: false, otaOnly: false });
  });

  it('counts a WhatsApp link with a number, never a share link', () => {
    const share = '<a href="https://api.whatsapp.com/send?text=Salah%20Salem%20https%3A%2F%2Fvenue.example">WhatsApp</a>';
    expect(byKey(assessHtml(share, context)).whatsapp).toBe(false);
    expect(byKey(assessHtml('<a href="https://api.whatsapp.com/send?phone=201001234567">Chat</a>', context)).whatsapp).toBe(true);
    expect(byKey(assessHtml('<a href="https://wa.me/201001234567">Chat</a>', context)).whatsapp).toBe(true);
  });

  it('counts insecure files only on a secure page', () => {
    expect(byKey(assessHtml(OLD, context)).mixedContent).toBe(false);
    expect(byKey(assessHtml(OLD, { ...context, finalUrl: 'http://hotel.example/' })).mixedContent).toBe(true);
  });

  it('reads the latest copyright year, and says nothing without one', () => {
    expect(copyrightYear('© 2012 - 2025 Hotel')).toBe(2025);
    expect(copyrightYear('جميع الحقوق محفوظة 2019')).toBe(2019);
    expect(copyrightYear('no year here')).toBeNull();
    expect(byKey(assessHtml('<html></html>', context)).fresh).toBeNull();
  });

  it('does not count Arabic that only sits inside a script, however the end tag is written', () => {
    const page = '<p>Welcome</p><script>var t = "مرحبا بيك"</script ><SCRIPT>x="أهلا"</SCRIPT\n>';
    expect(outsideScripts(page)).toBe('<p>Welcome</p>');
    expect(byKey(assessHtml(page, context)).arabic).toBe(false);
    expect(outsideScripts('<p>a</p><script>never closed مرحبا')).toBe('<p>a</p>');
  });

  it('reads an address typed without its scheme, and refuses others', () => {
    expect(normaliseSiteUrl('eskaleh.net')).toBe('http://eskaleh.net/');
    expect(normaliseSiteUrl('ftp://x.example')).toBeNull();
    expect(normaliseSiteUrl('https://user:pw@x.example')).toBeNull();
    expect(normaliseSiteUrl('  ')).toBeNull();
  });
});

const page = (body: string, init: ResponseInit = {}) =>
  new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, ...init });

describe('fetching a client website', () => {
  const publicOnly = async (host: string) => !['internal.example', '169.254.169.254'].includes(host);

  it('follows a redirect to https and scores the page it lands on', async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      String(url).startsWith('http:')
        ? new Response(null, { status: 301, headers: { location: 'https://hotel.example/' } })
        : page(MODERN),
    ) as unknown as typeof fetch;
    const result = await checkWebsite('hotel.example', { fetcher, hostCheck: publicOnly, now: () => Date.UTC(2026, 11, 29) });
    expect(result).toMatchObject({ reachable: true, finalUrl: 'https://hotel.example/', score: 100, fixes: [] });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('never requests a redirect that points inside the network', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://internal.example/admin' } })) as unknown as typeof fetch;
    const result = await checkWebsite('https://hotel.example', { fetcher, hostCheck: publicOnly });
    expect(result).toMatchObject({ reachable: false, error: 'not_public', fixes: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refuses an unusual port before any request', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    expect(await checkWebsite('http://hotel.example:6379/', { fetcher, hostCheck: publicOnly })).toMatchObject({ error: 'not_public' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('stops after four redirects', async () => {
    let n = 0;
    const fetcher = (async () => new Response(null, { status: 302, headers: { location: `https://hotel.example/${++n}` } })) as unknown as typeof fetch;
    expect(await checkWebsite('https://hotel.example', { fetcher, hostCheck: publicOnly })).toMatchObject({ error: 'too_many_redirects', reachable: false });
  });

  it('reports a dead site as the first thing to fix', async () => {
    const fetcher = (async () => new Response('gone', { status: 500 })) as unknown as typeof fetch;
    expect(await checkWebsite('https://hotel.example', { fetcher, hostCheck: publicOnly })).toMatchObject({
      reachable: false, status: 500, error: 'http', fixes: ['reachable'],
    });
  });

  it('refuses a page that is not HTML', async () => {
    const fetcher = (async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } })) as unknown as typeof fetch;
    expect(await checkWebsite('https://hotel.example', { fetcher, hostCheck: publicOnly })).toMatchObject({ error: 'not_html' });
  });
});

describe('the website-check action', () => {
  const user = { uid: 'ws-a' };
  const fetcher = (async () => page(MODERN)) as unknown as typeof fetch;
  const hostCheck = async () => true;

  it('reads the address from the record in the caller workspace, never from the request', async () => {
    const query = vi.fn(async () => ({ rows: [{ website: 'https://hotel.example' }] }));
    const result = await websiteCheckAction(user, { companyId: 'c1', website: 'http://internal.example' }, { query, fetcher, hostCheck });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('workspace_id = $1 and id = $2'), ['ws-a', 'c1']);
    expect(result).toMatchObject({ status: 200, body: { url: 'https://hotel.example/' } });
  });

  it('answers 404 for a client of another workspace and 409 for a client with no site', async () => {
    expect(await websiteCheckAction(user, { companyId: 'other' }, { query: async () => ({ rows: [] }), fetcher, hostCheck })).toMatchObject({ status: 404 });
    expect(await websiteCheckAction(user, { companyId: 'c1' }, { query: async () => ({ rows: [{ website: ' ' }] }), fetcher, hostCheck })).toMatchObject({ status: 409, body: { code: 'no_website' } });
    expect(await websiteCheckAction(user, {}, { query: async () => ({ rows: [] }), fetcher, hostCheck })).toMatchObject({ status: 400 });
  });
});
