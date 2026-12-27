#!/usr/bin/env node
/**
 * Route-by-route accessibility and responsive audit of the running CRM.
 *
 * It drives a real Chrome against the local rig (scripts/rig-up.sh), signs in through the
 * real login form, and for every route records:
 *
 *   * axe-core violations (WCAG 2.0/2.1 A and AA, plus best-practice as advisory),
 *   * page-level horizontal overflow at 320, 375, 768, 1024, 1280 and 1440,
 *   * a keyboard walk: the first 30 Tab stops, whether each stop draws a visible focus ring,
 *     and whether anything focusable is hidden from assistive technology,
 *   * the accessibility tree, for interactive nodes with no accessible name,
 *   * touch targets under 24x24 CSS pixels,
 *   * a dialog pass (focus moves in, Tab stays inside, Escape returns focus to the opener),
 *   * the Kanban board, to prove a card can change stage without a drag,
 *   * a reduced-motion pass.
 *
 * Output: docs/a11y/a11y-audit.json (the full record), docs/a11y/a11y-audit.md (the same, readable),
 * and JPEG screenshots under docs/a11y/screens.
 *
 * Usage:
 *   scripts/rig-up.sh                     # once, in another shell
 *   node scripts/a11y/audit.mjs           # or: pnpm run audit:a11y
 *
 * The extracted apps (#203 and the seven-app split) live outside `src/` and `api/`, so this script
 * finds them on disk instead of listing them: every directory under `apps/` is a candidate, and an
 * app is audited only when its base URL is configured.
 *
 *   A11Y_APP_URL_<SLUG>      base URL of the running app, e.g. A11Y_APP_URL_CRM=http://127.0.0.1:3100
 *   A11Y_APP_ROUTES_<SLUG>   comma-separated paths to audit, default "/"
 *   A11Y_APP_SIGNIN_<SLUG>   the app's own sign-in route, e.g. /login. The audit signs in there with
 *                            RIG_EMAIL/RIG_PASSWORD before it opens the app's other routes, so what
 *                            it measures is the screen behind the sign-in screen rather than the
 *                            sign-in screen again. An app whose session cannot be established fails
 *                            the coverage gate by name; it is never reported as audited.
 *   A11Y_APP_SIGNED_OUT_<SLUG> comma-separated routes that are deliberately the sign-in screen; they
 *                            are audited before the sign-in, default "/login"
 *   A11Y_APP_PUBLIC_<SLUG>   comma-separated routes that need no account, e.g. /offer. They are
 *                            audited before the sign-in too, and fail if they show a login form
 *   A11Y_APP_EXCLUDE        comma-separated app names this run deliberately does not audit, each
 *                            optionally `name=reason`, e.g. `crm-sales=not deployed yet`. The reason
 *                            is printed with the exclusion, so the output says what is not covered
 *                            and why instead of leaving it to be inferred from a missing line.
 *
 * An app with no base URL is recorded as skipped, and a skipped app fails the run unless it is
 * named in A11Y_APP_EXCLUDE. Coverage is a gate of its own: a required app cannot be skipped into a
 * green run, an exclusion has to be explicit and is printed, and a run that audited nothing at all
 * fails because an empty result is a broken run rather than a clean one. With no `apps/` directory
 * the legacy routes are the whole coverage and the output says so in one line.
 *
 * Environment: APP_URL, RIG_EMAIL, RIG_PASSWORD, CHROME_PATH, A11Y_OUT, A11Y_SHOTS, and the
 * per-app variables above.
 *
 * Exit code: 0 when every audited route is free of serious and critical axe findings, 1 when one is
 * present. Moderate and minor findings, unnamed controls, small targets and translation leaks are
 * reported in the artifact and do not fail the run. scripts/a11y/gate.mjs says why the line sits
 * there, and tests/a11y-gate.test.ts pins it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { evaluateGate, parseExclusions } from './gate.mjs';
import { appRouteRenderFailure } from './app-route.mjs';
import { signInToApp } from './app-session.mjs';

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');

const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const EMAIL = process.env.RIG_EMAIL ?? 'rig@aqarcode.test';
const PASSWORD = process.env.RIG_PASSWORD ?? 'RigPass1234';
const AUTH_EMULATOR = process.env.RIG_AUTH_EMULATOR ?? 'http://127.0.0.1:9099';
const CHROME_PATH = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
const OUT_JSON = process.env.A11Y_OUT ?? 'docs/a11y/a11y-audit.json';
const SHOTS_DIR = process.env.A11Y_SHOTS ?? 'docs/a11y/screens';

const WIDTHS = [320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920];

/**
 * The translation catalogue, so the text pass can tell a real sentence from a key that was never
 * resolved. A missing key renders as its own dotted path ("companies.websiteStatuses.has"), which
 * no contrast, overflow or keyboard check can see, and which reads as gibberish to a customer.
 */
const CATALOGUE = {};
for (const locale of ['ar', 'en']) {
  CATALOGUE[locale] = JSON.parse(await readFile(new URL(`../../packages/i18n/src/${locale}.json`, import.meta.url), 'utf8'));
}
const NAMESPACES = Object.keys(CATALOGUE.ar);

/** True when the dotted path exists in the catalogue. */
function resolves(dotted) {
  return ['ar', 'en'].some((locale) => {
    let node = CATALOGUE[locale];
    for (const part of dotted.split('.')) {
      if (node === null || typeof node !== 'object' || !(part in node)) return false;
      node = node[part];
    }
    return typeof node === 'string';
  });
}
const SHOT_WIDTHS = [1440, 375];
const TAB_STOPS = 30;

/** Every screen the issue names, plus the dialogs and the boards that hang off them. */
const ROUTES = [
  { name: 'Dashboard', path: '/', core: true },
  { name: 'Companies (table)', path: '/companies', core: true },
  { name: 'Company detail', path: '/companies/:companyId', core: true },
  { name: 'Contacts', path: '/contacts', core: true },
  { name: 'Opportunities (board)', path: '/opportunities', core: true },
  { name: 'Activities', path: '/activities' },
  { name: 'Follow-ups', path: '/follow-ups', core: true },
  { name: 'Imports', path: '/imports', core: true },
  { name: 'Reports', path: '/reports', core: true },
  { name: 'Settings', path: '/settings', core: true },
  { name: 'Prospects', path: '/prospects' },
  { name: 'Ideas', path: '/ideas' },
  { name: 'Competitors', path: '/competitors' },
  { name: 'Competitor detail', path: '/competitors/:competitorId' },
  { name: 'Assistant', path: '/assistant' },
  { name: 'Campaigns', path: '/campaigns' },
  { name: 'Jobs', path: '/jobs' },
  { name: 'Social', path: '/social' },
  { name: 'Websites', path: '/websites' },
  { name: 'Website pricing', path: '/websites/pricing' },
  { name: 'Channels', path: '/channels' },
  { name: 'Work matching', path: '/matching' },
  { name: 'Style guide', path: '/style' },
];

const PUBLIC_ROUTES = [
  { name: 'Privacy policy', path: '/privacy-policy' },
  { name: 'Terms of use', path: '/terms' },
  { name: 'Data deletion', path: '/data-deletion' },
  { name: 'Data deletion confirmation', path: '/data-deletion/confirmed' },
];

/**
 * Every directory under `apps/` is a candidate, described in the same shape as the route lists
 * above: a name, a path and whether it is required. Nothing is audited until that app's base URL
 * is configured, so an app that has not been deployed yet, or a checkout without `apps/`, cannot
 * fail the job and cannot pretend to have passed it either.
 */
function configuredApps() {
  let names = [];
  try {
    names = readdirSync(path.join(process.cwd(), 'apps'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  return names.sort().map((name) => {
    const slug = name.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
    const baseUrl = (process.env[`A11Y_APP_URL_${slug}`] ?? '').trim().replace(/\/$/, '');
    const paths = (process.env[`A11Y_APP_ROUTES_${slug}`] ?? '/')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    // Routes whose signed-out screen is the thing under audit. `/login` is the default because
    // that is the route every run before this one declared; a second sign-in path has to be named
    // here rather than guessed, so the declaration stays visible in the workflow.
    const signedOutPaths = new Set(
      (process.env[`A11Y_APP_SIGNED_OUT_${slug}`] ?? '/login')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );
    const publicPaths = new Set(
      (process.env[`A11Y_APP_PUBLIC_${slug}`] ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );
    // The app's own sign-in route, when this run declares one. Signing in is what puts the audit
    // behind the sign-in screen; an app with no value here is audited signed out exactly as before,
    // and a protected route it declares then fails the coverage gate by name instead of being
    // counted as the sign-in screen.
    const signInPath = (process.env[`A11Y_APP_SIGNIN_${slug}`] ?? '').trim();
    return {
      name,
      slug,
      baseUrl,
      signInPath,
      routes: paths.map((routePath) => ({
        name: `${name} ${routePath}`,
        path: routePath,
        core: true,
        signedOut: signedOutPaths.has(routePath) || publicPaths.has(routePath),
        publicPage: publicPaths.has(routePath),
      })),
    };
  });
}

/**
 * Coverage used to be decided here as well as in gate.mjs. The two checks disagreed about shape and
 * printed the coverage twice, so the audit now asks gate.mjs once: gateCoverage/evaluateGate own
 * what coverage means, and this file only supplies the record.
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function signInThroughTheForm(page) {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 240)));
  await page.goto(APP_URL + '/', { waitUntil: 'networkidle2' });
  await page.waitForSelector('input[type=email]', { timeout: 30000 });
  await page.type('input[type=email]', EMAIL);
  await page.type('input[type=password]', PASSWORD);
  await page.click('form button[type=submit]');

  // Authentication and workspace bootstrap are separate async phases. Wait for either the
  // authenticated shell or an explicit auth error, then fail with the visible reason instead
  // of a generic selector timeout that hides why the rig could not sign in.
  await page.waitForFunction(
    () => Boolean(document.querySelector('main#crm-main') || document.querySelector('[role="alert"]')),
    { timeout: 60000 },
  ).catch(async () => {
    const state = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      body: (document.body?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 1200),
      inputs: Array.from(document.querySelectorAll('input')).map((input) => ({
        type: input.type,
        valueLength: input.value.length,
        invalid: input.getAttribute('aria-invalid'),
      })),
    }));
    throw new Error(`Login did not reach the CRM shell or show an auth error within 60s: ${JSON.stringify({ state, pageErrors })}`);
  });

  const alert = await page.$eval('[role="alert"]', (element) => element.textContent?.trim() ?? '').catch(() => '');
  if (alert) {
    throw new Error(`Login rejected by the app: ${alert}; browser errors: ${JSON.stringify(pageErrors)}`);
  }
  await page.waitForSelector('main#crm-main', { timeout: 60000 });
  await sleep(1500);
}

/** An ID token from the emulator, so the audit can read one real company id to open. */
async function emulatorToken() {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, returnSecureToken: true }),
    },
  );
  if (!response.ok) throw new Error(`auth emulator refused the rig user: ${response.status}`);
  return (await response.json()).idToken;
}

async function firstCompanyId(token) {
  const response = await fetch(`${APP_URL}/api/db/companies-page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ limit: 1 }),
  });
  const payload = await response.json();
  const id = payload?.items?.[0]?.id ?? payload?.companies?.[0]?.id ?? payload?.rows?.[0]?.id;
  if (!id) throw new Error(`no company in the rig workspace: ${JSON.stringify(payload).slice(0, 200)}`);
  return id;
}

/**
 * One competitor id from the rig workspace, for the competitor detail screen.
 *
 * A competitor is not something the rig guarantees: the seed writes one so the detail screen is
 * audited for real, but a workspace that has none returns null and the screen is recorded as
 * skipped with that reason rather than failing the whole run over missing demo data.
 */
async function firstCompetitorId(token) {
  const response = await fetch(`${APP_URL}/api/db/competitors-page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ limit: 1 }),
  });
  const payload = await response.json();
  return payload?.items?.[0]?.id ?? payload?.competitors?.[0]?.id ?? payload?.rows?.[0]?.id ?? null;
}

/** A route path with the ids it needs filled in. */
function routeUrl(routePath, { companyId, competitorId }) {
  return routePath.replace(':companyId', companyId).replace(':competitorId', competitorId);
}

/** Load a route and wait for its screen to settle. */
async function openRoute(page, url) {
  await page.goto(APP_URL + url, { waitUntil: 'networkidle2' });
  try {
    await page.waitForSelector('main#crm-main', { timeout: 30000 });
  } catch (cause) {
    // Preserve the rendered state when auth/workspace bootstrap fails. A generic selector timeout
    // does not distinguish a signed-out page, a workspace error, or a route-rendering regression.
    const state = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      body: (document.body?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 1200),
      hasCrmMain: Boolean(document.querySelector('main#crm-main')),
      alerts: Array.from(document.querySelectorAll('[role="alert"]'))
        .map((element) => (element.textContent ?? '').trim().slice(0, 240)),
      inputTypes: Array.from(document.querySelectorAll('input')).map((input) => input.type),
      rootChildren: Array.from(document.querySelector('#root')?.children ?? [])
        .map((element) => ({ tag: element.tagName.toLowerCase(), id: element.id, className: String(element.className).slice(0, 100) })),
    }));
    throw new Error(`Route ${url} did not render main#crm-main after navigation: ${JSON.stringify(state)}; cause: ${String(cause)}`);
  }
  // Screens are lazy chunks: give the chunk and its first query time to land.
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), { timeout: 15000 }).catch(() => {});
  await sleep(900);
}

/**
 * What the screen cost to appear, read from the browser's own buffered entries.
 *
 * The layout shift is comparable between runs. The paint time is not a production number: the
 * applications are served by a development server here, which compiles on the first request. It is
 * recorded so a screen that is far slower than its neighbours is visible, and nothing gates on it.
 * Read it before any viewport change, because resizing the page shifts the layout by itself.
 */
async function webVitals(page) {
  return page.evaluate(async () => {
    const buffered = (type) =>
      new Promise((resolve) => {
        const observer = new PerformanceObserver((list) => {
          observer.disconnect();
          resolve(list.getEntries());
        });
        observer.observe({ type, buffered: true });
        setTimeout(() => {
          observer.disconnect();
          resolve([]);
        }, 300);
      });
    const paints = await buffered('largest-contentful-paint');
    const shifts = await buffered('layout-shift');
    const last = paints.at(-1);
    return {
      lcpMs: last ? Math.round(last.startTime) : null,
      lcpElement: last?.element ? last.element.tagName.toLowerCase() : null,
      cls: Number(shifts.filter((shift) => !shift.hadRecentInput).reduce((sum, shift) => sum + shift.value, 0).toFixed(4)),
    };
  });
}

async function runAxe(page) {
  await page.addScriptTag({ path: AXE_PATH });
  const result = await page.evaluate(async () => {
    const outcome = await window.axe.run(document, {
      resultTypes: ['violations', 'incomplete'],
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    });
    const simplify = (list) =>
      list.map((item) => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        tags: item.tags,
        nodes: item.nodes.slice(0, 6).map((node) => ({ target: node.target.join(' '), summary: node.failureSummary })),
        nodeCount: item.nodes.length,
      }));
    return { violations: simplify(outcome.violations), incomplete: simplify(outcome.incomplete) };
  });
  return result;
}

async function overflowAt(page, width) {
  await page.setViewport({ width, height: 900 });
  await sleep(250);
  return page.evaluate(() => {
    const doc = document.documentElement;
    const elements = Array.from(document.querySelectorAll('body *'));
    // Ask the page whether it can actually be dragged sideways, in both directions. Measuring the
    // leftmost element instead reports every fixed layer that sits outside the viewport as overflow,
    // even though the viewport clips it and nothing scrolls; measuring only scrollWidth on the right
    // misses a right-to-left document, which extends to the left.
    const start = window.scrollX;
    window.scrollTo(9999, window.scrollY);
    const right = window.scrollX;
    window.scrollTo(-9999, window.scrollY);
    const left = window.scrollX;
    window.scrollTo(start, window.scrollY);
    const over = Math.max(Math.abs(right - start), Math.abs(left - start), Math.max(0, doc.scrollWidth - doc.clientWidth));
    const wide = [];
    if (over > 1) {
      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && (rect.right > doc.clientWidth + 1 || rect.left < -1)) {
          wide.push({
            tag: el.tagName.toLowerCase(),
            cls: (el.getAttribute('class') ?? '').slice(0, 90),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
          });
          if (wide.length >= 5) break;
        }
      }
    }
    return { width: doc.clientWidth, overflow: Math.max(0, over), widest: wide };
  });
}

const describeFocus = () =>
  // Runs in the page.
  (() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { atBody: true };
    const style = getComputedStyle(el);
    const name =
      el.getAttribute('aria-label') ||
      el.getAttribute('aria-labelledby') ||
      (el.labels && el.labels[0] ? el.labels[0].textContent.trim() : '') ||
      el.textContent.trim() ||
      el.getAttribute('placeholder') ||
      el.getAttribute('title') ||
      '';
    // The design system uses a 1px :focus-visible outline. Do not count a permanent
    // elevation shadow as a focus indicator: it is present before focus as well.
    const outlineVisible = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
    const rect = el.getBoundingClientRect();
    return {
      atBody: false,
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') ?? '',
      name: name.replace(/\s+/g, ' ').slice(0, 60),
      tabindex: el.getAttribute('tabindex') ?? '',
      ring: outlineVisible ? 'outline' : 'none',
      inHidden: Boolean(el.closest('[aria-hidden="true"]')),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
      offscreen: rect.width === 0 && rect.height === 0,
    };
  })();

async function keyboardWalk(page) {
  // Start from the top of the document, the way a keyboard user arrives.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo(0, 0);
  });

  // Snapshot how every tabbable element looks when it is NOT focused. A focus indicator is a
  // visible change, so it is measured as a difference from this baseline rather than by looking
  // for one particular CSS property: the app draws some rings with box-shadow, some with a border
  // and a background, and the platform draws its own outline on a plain link.
  const baseline = await page.evaluate(() => {
    const style = (el) => {
      const computed = getComputedStyle(el);
      return [
        computed.outlineStyle,
        computed.outlineWidth,
        computed.outlineColor,
        computed.boxShadow,
        computed.borderColor,
        computed.backgroundColor,
        computed.clipPath,
        computed.visibility,
      ].join('|');
    };
    const els = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
      .filter((el) => el.tabIndex >= 0);
    return els.map((el, index) => {
      el.setAttribute('data-a11y-idx', String(index));
      return { index, style: style(el) };
    });
  });
  const baselineByIndex = new Map(baseline.map((entry) => [entry.index, entry.style]));

  const stops = [];
  for (let index = 0; index < TAB_STOPS; index += 1) {
    await page.keyboard.press('Tab');
    // Two frames: the focus-visible style is applied on the next paint, not on the key event.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const stop = await page.evaluate((snapshot) => {
      const el = document.activeElement;
      if (!el || el === document.body) return { atBody: true };
      const computed = getComputedStyle(el);
      const style = [
        computed.outlineStyle,
        computed.outlineWidth,
        computed.outlineColor,
        computed.boxShadow,
        computed.borderColor,
        computed.backgroundColor,
        computed.clipPath,
        computed.visibility,
      ].join('|');
      const idx = el.getAttribute('data-a11y-idx');
      const before = idx === null ? undefined : snapshot[idx];
      const name =
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        (el.labels && el.labels[0] ? el.labels[0].textContent.trim() : '') ||
        el.textContent.trim() ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        '';
      const rect = el.getBoundingClientRect();
      return {
        atBody: false,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') ?? '',
        name: name.replace(/\s+/g, ' ').slice(0, 60),
        tabindex: el.getAttribute('tabindex') ?? '',
        // "changed" means the browser drew something different for this element when it took focus.
        ring: before === undefined ? 'unmeasured' : style !== before ? 'changed' : 'none',
        inHidden: Boolean(el.closest('[aria-hidden="true"]')),
        w: Math.round(rect.width),
        h: Math.round(rect.height),
      };
    }, Object.fromEntries(baselineByIndex));
    if (stop.atBody) break;
    stops.push(stop);
    // A dialog or the palette swallows the rest of the walk; that is the dialog pass's job.
    if (stop.role === 'dialog') break;
  }
  const noRing = stops.filter((stop) => stop.ring === 'none');
  const inHidden = stops.filter((stop) => stop.inHidden);
  return { stops, noRing, inHidden };
}

async function accessibilityTree(page) {
  const tree = await page.accessibility.snapshot({ interestingOnly: true });
  const interactiveRoles = new Set([
    'button',
    'link',
    'textbox',
    'searchbox',
    'combobox',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'menuitem',
    'slider',
    'spinbutton',
    'listbox',
    'option',
    'dialog',
  ]);
  const unnamed = [];
  const walk = (node) => {
    if (!node) return;
    if (node.role && interactiveRoles.has(node.role) && !(node.name ?? '').trim()) {
      unnamed.push({ role: node.role, value: (node.value ?? '').toString().slice(0, 40) });
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  return unnamed;
}

/**
 * Text pass: a rendered string that is still a translation key, or a bare dotted identifier that
 * looks like one. Quiet on purpose - it only reports text that is a single token with no spaces,
 * skips code, URLs, domains, e-mail addresses, file names and version numbers, and separates a
 * definite miss (a known namespace whose path does not exist) from a dotted identifier that merely
 * looks suspicious.
 */
async function translationLeaks(page, namespaces) {
  return page.evaluate((knownNamespaces) => {
    const TLD = new Set(['com', 'net', 'org', 'io', 'eg', 'dev', 'app', 'co', 'test', 'local', 'sa', 'ae', 'uk', 'me']);
    const FILE = new Set(['json', 'md', 'png', 'jpg', 'jpeg', 'svg', 'css', 'js', 'mjs', 'ts', 'tsx', 'html', 'pdf', 'csv', 'xlsx', 'woff2', 'txt']);
    const path = (el) => {
      const field = el.closest('[data-field-label]')?.getAttribute('data-field-label');
      const label = el.getAttribute?.('aria-label');
      const tag = el.tagName.toLowerCase();
      const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)[0];
      return [tag, field ? `[${field}]` : '', label ? `"${label.slice(0, 30)}"` : '', cls ? `.${cls}` : '']
        .filter(Boolean)
        .join('');
    };
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = (node.nodeValue ?? '').trim();
      if (!raw || /\s/.test(raw)) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('code, pre, kbd, samp, [contenteditable="true"], script, style')) continue;
      if (!/[.]/.test(raw)) continue;
      if (/^https?:|^www\.|^\/|^[\w.-]+@[\w.-]+$/.test(raw)) continue;
      const parts = raw.split('.');
      if (parts.length < 2) continue;
      if (parts.every((part) => /^\d+$/.test(part))) continue;
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(parts[0])) continue;
      if (!parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) continue;
      const last = parts[parts.length - 1].toLowerCase();
      if (TLD.has(last) || FILE.has(last)) continue;
      if (knownNamespaces.includes(parts[0])) {
        found.push({ text: raw, selector: path(parent), kind: 'translation-key' });
      } else {
        found.push({ text: raw, selector: path(parent), kind: 'dotted-identifier' });
      }
    }
    return found.slice(0, 20);
  }, namespaces);
}

async function smallTargets(page) {
  return page.evaluate(() => {
    const selector = 'a[href], button, [role="button"], [role="link"], [role="tab"], input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const small = [];
    for (const el of Array.from(document.querySelectorAll(selector))) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      // WCAG 2.2 exempts links inside a sentence; a link that fills its line is text, not a target.
      const inlineText = el.tagName === 'A' && rect.height <= 22 && el.closest('p, li, span');
      if (inlineText) continue;
      if (rect.width < 24 || rect.height < 24) {
        small.push({
          tag: el.tagName.toLowerCase(),
          name: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    }
    return small;
  });
}

async function dialogPass(page, openerName) {
  const result = { opener: openerName, opened: false, focusMovedIn: false, trapHolds: true, escapeReturns: false, notes: [] };
  const opener = await page.evaluateHandle((name) => {
    const candidates = Array.from(document.querySelectorAll('button'));
    return candidates.find((el) => (el.getAttribute('aria-label') ?? '').includes(name) || (el.textContent ?? '').includes(name)) ?? null;
  }, openerName);
  const element = opener.asElement();
  if (!element) {
    result.notes.push(`no button matching "${openerName}" on this screen`);
    return result;
  }
  await element.evaluate((el) => el.setAttribute('data-a11y-opener', '1'));
  await element.click();
  await sleep(600);
  result.opened = await page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')));
  if (!result.opened) {
    result.notes.push('the dialog did not open');
    return result;
  }
  result.focusMovedIn = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
  });
  for (let index = 0; index < 12; index += 1) {
    await page.keyboard.press('Tab');
    await sleep(30);
    const inside = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
    });
    if (!inside) {
      result.trapHolds = false;
      result.notes.push('forward Tab escaped the dialog');
      break;
    }
  }
  // Reverse traversal matters too: a dialog that traps Tab but lets Shift+Tab escape
  // is still not a complete keyboard focus trap.
  if (result.trapHolds) {
    for (let index = 0; index < 12; index += 1) {
      // Puppeteer has no "Shift+Tab" key name; the modifier is held down explicitly.
      await page.keyboard.down('Shift');
      await page.keyboard.press('Tab');
      await page.keyboard.up('Shift');
      await sleep(30);
      const inside = await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
      });
      if (!inside) {
        result.trapHolds = false;
        result.notes.push('reverse Shift+Tab escaped the dialog');
        break;
      }
    }
  }
  await page.keyboard.press('Escape');
  await sleep(500);
  result.escapeReturns = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const active = document.activeElement;
    return !dialog && Boolean(active && active.getAttribute('data-a11y-opener') === '1');
  });
  if (!result.escapeReturns) {
    const landed = await page.evaluate(describeFocus);
    result.notes.push(`Escape left focus on ${JSON.stringify(landed).slice(0, 160)}`);
    // Close it again so the next pass starts clean.
    await page.keyboard.press('Escape');
    await sleep(300);
  }
  return result;
}

/** A card must change stage without a mouse drag. The card carries quick actions for exactly that. */
async function kanbanKeyboardPass(page) {
  const result = { cards: 0, withAdvanceAction: 0, reachable: false, notes: [] };
  await page.setViewport({ width: 1440, height: 900 });
  await openRoute(page, '/opportunities');
  // Every rendered OpportunityCard owns a custom combobox trigger for its stage. Count
  // that component contract, not generic list-item selectors that miss the cards.
  result.cards = await page.evaluate(() => document.querySelectorAll('button[role="combobox"][aria-label*="—"]').length);
  const advance = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll(
      'button[aria-label="المرحلة التالية"], button[aria-label="Advance to next stage"]',
    ));
    return { count: buttons.length, names: buttons.slice(0, 3).map((button) => button.getAttribute('aria-label')) };
  });
  result.withAdvanceAction = advance.count;
  result.advanceNames = advance.names;
  if (advance.count === 0) {
    result.notes.push('no localized next-stage button was found on an opportunity card');
    return result;
  }
  // The card's advance button is revealed when focus enters the card. Tab to that exact
  // action (not the stage combobox), activate it, verify the displayed stage changes, then
  // restore the original option with keyboard input so the audit leaves the workspace unchanged.
  const buttonSelector = 'button[aria-label="المرحلة التالية"], button[aria-label="Advance to next stage"]';
  const target = await page.evaluate((query) => {
    const button = document.querySelector(query);
    const card = button?.closest('.group.relative');
    const combobox = card?.querySelector('button[role="combobox"][aria-label*="—"]');
    if (!combobox) return null;
    combobox.setAttribute('data-a11y-stage-target', '1');
    return {
      label: combobox.innerText.trim(),
      selector: 'button[role="combobox"][data-a11y-stage-target="1"]',
    };
  }, buttonSelector);
  if (!target) {
    result.notes.push('the next-stage button was not associated with its opportunity card combobox');
    return result;
  }
  let reached = false;
  for (let index = 0; index < 180; index += 1) {
    await page.keyboard.press('Tab');
    const hit = await page.evaluate((query) => document.activeElement === document.querySelector(query), buttonSelector);
    if (hit) {
      reached = true;
      break;
    }
  }
  result.reachable = reached;
  if (!reached) {
    result.notes.push('the card next-stage button was not reachable by Tab within 180 stops');
    return result;
  }
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    (query, before) => {
      const control = document.querySelector(query);
      return Boolean(control && control.innerText.trim() !== before);
    },
    { timeout: 5000 },
    target.selector,
    target.label,
  ).catch(() => {});
  // The card re-renders when its stage changes, and the marker attribute goes with it, so the
  // reading is guarded rather than thrown: a missing control is a note, not the end of the run.
  result.stageChanged = await page
    .evaluate(
      (query, before) => {
        const control = document.querySelector(query);
        return Boolean(control && control.innerText.trim() !== before);
      },
      target.selector,
      target.label,
    )
    .catch(() => false);
  if (!result.stageChanged) {
    result.notes.push('Enter on the focused next-stage button did not change the displayed card stage');
  } else {
    // Restore through the same custom combobox keyboard interaction, not a database write
    // helper or a mouse click. The highlighted option starts at the current stage.
    // Re-mark the control on the re-rendered card before restoring.
    await page
      .evaluate((query) => {
        const button = document.querySelector(query);
        const card = button?.closest('.group.relative');
        const combobox = card?.querySelector('button[role="combobox"][aria-label*="—"]');
        if (combobox) combobox.setAttribute('data-a11y-stage-target', '1');
      }, buttonSelector)
      .catch(() => {});
    await page.waitForSelector(target.selector, { timeout: 5000 }).catch(() => {});
    await page.evaluate((query) => document.querySelector(query)?.focus(), target.selector).catch(() => {});
    await page.keyboard.press('Enter');
    await page.waitForSelector('[role="listbox"]', { timeout: 3000 });
    const options = await page.$eval('[role="listbox"] [role="option"]', (nodes) =>
      nodes.map((node) => ({
        label: (node.textContent ?? '').trim(),
        selected: node.getAttribute('aria-selected') === 'true',
      })),
    );
    const originalIndex = options.findIndex((option) => option.label === target.label);
    const currentIndex = options.findIndex((option) => option.selected);
    if (originalIndex < 0 || currentIndex < 0) {
      result.notes.push('could not identify the original and current stage options to restore the audit fixture');
      await page.keyboard.press('Escape');
    } else {
      const key = originalIndex < currentIndex ? 'ArrowUp' : 'ArrowDown';
      for (let index = 0; index < Math.abs(originalIndex - currentIndex); index += 1) {
        await page.keyboard.press(key);
      }
      await page.keyboard.press('Enter');
      await page.waitForFunction(
        (query, label) => document.querySelector(query)?.innerText.trim() === label,
        { timeout: 5000 },
        target.selector,
        target.label,
      );
      result.stageRestored = true;
    }
  }
  return result;
}

async function reducedMotionPass(page) {
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await openRoute(page, '/');
  const long = await page.evaluate(() => {
    const slow = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const style = getComputedStyle(el);
      const parse = (value) => Math.max(...value.split(',').map((part) => parseFloat(part) || 0));
      const transition = parse(style.transitionDuration || '0s');
      const animation = parse(style.animationDuration || '0s');
      if (Math.max(transition, animation) > 0.3) {
        slow.push({ tag: el.tagName.toLowerCase(), cls: (el.getAttribute('class') ?? '').slice(0, 70), seconds: Math.max(transition, animation) });
      }
    }
    return slow.slice(0, 10);
  });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  return { slowCssTransitions: long };
}

async function setLocale(page, locale) {
  await page.evaluate((value) => localStorage.setItem('aqarcode_crm_locale', value), locale);
}

async function setTheme(page, theme) {
  // Both places the shell reads: the legacy app reads localStorage, and a Next.js application
  // renders the class on <html> from the cookie, so setting one alone would audit the other theme
  // while the record said this one.
  await page.evaluate((value) => {
    localStorage.setItem('aqar.theme', value);
    document.cookie = `aqar_theme=${value}; path=/; max-age=31536000; samesite=lax`;
  }, theme);
}

async function shoot(page, name, direction) {
  await mkdir(SHOTS_DIR, { recursive: true });
  for (const width of SHOT_WIDTHS) {
    await page.setViewport({ width, height: 900 });
    await sleep(400);
    const file = path.join(SHOTS_DIR, `${name}-${direction}-${width}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 70, fullPage: false });
  }
}

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}


/**
 * The spacing scale, measured from the DOM.
 *
 * Every shell region, card and action row is built from one scale: 4, 8, 12, 16, 24, 32. Reading
 * the CSS would only prove the stylesheet says the right thing; this reads the computed padding
 * and margin the browser actually applied, so a class that never resolved, a hand-written 13px and
 * a second scale all show up as the same finding. A value outside the scale is a design question,
 * not something to round.
 */
const SPACING_SCALE = (() => {
  // The scale is the token file's, read rather than restated: --space-1..8 is the spacing layer the
  // style-layer guard enforces, and a second list here would be a second scale.
  const tokens = readFileSync(path.join(process.cwd(), 'packages', 'design-tokens', 'tokens.css'), 'utf8');
  const steps = [...tokens.matchAll(/--space-(\d+):\s*(\d+)px/g)].map((match) => Number(match[2]));
  return [0, ...new Set(steps)].sort((a, b) => a - b);
})();

const SPACING_TARGETS = [
  { region: 'header', selector: '.crm-shell-header' },
  { region: 'content frame', selector: '.crm-shell-content' },
  { region: 'route content', selector: '.crm-route-content' },
  { region: 'sidebar', selector: '.crm-shell-sidebar' },
  { region: 'sidebar nav', selector: '.crm-shell-nav' },
  { region: 'nav group', selector: '.crm-shell-nav-group' },
  { region: 'nav item', selector: '.crm-shell-nav li > *' },
  { region: 'footer', selector: '.crm-shell-footer' },
  { region: 'card', selector: '.crm-foundation-card, .crm-card, .crm-panel' },
  { region: 'action row', selector: '.crm-page-actions, .crm-runtime-actions, .crm-page-header', optional: true },
];

/**
 * The regions that are page content rather than the shared shell: a card, an action row. They are
 * measured on every legacy page, and on an app route only when the route happens to render one.
 */
const CONTENT_REGIONS = new Set(['card', 'action row']);

/**
 * The sign-in screen's five regions, marked in the markup with `data-a11y-auth`.
 *
 * The sign-in screen sits outside the workspace shell, so none of the regions above exist on it and
 * the pass used to skip it entirely: the one screen every reader has to pass through was the one
 * screen whose spacing nothing measured. These five are required, not optional - a region the page
 * does not carry is a finding, because a screen that quietly loses its form is not a pass.
 */
const AUTH_SPACING_TARGETS = [
  { region: 'auth card', selector: '[data-a11y-auth="card"]' },
  { region: 'auth form', selector: '[data-a11y-auth="form"]' },
  { region: 'auth field', selector: '[data-a11y-auth="field"]' },
  { region: 'auth submit', selector: '[data-a11y-auth="submit"]' },
  { region: 'auth footer', selector: '[data-a11y-auth="footer"]' },
];

/**
 * Measures the shell regions, the card and the action row on one page - or the targets it is given,
 * such as the sign-in screen's five regions.
 *
 * `contentRegionsOptional` relaxes the page-content regions for the extracted apps. The shared
 * shell is what every app route has in common, and it is what this pass exists to hold to the
 * scale; an app screen can legitimately be a table with no card on it, and failing the whole run
 * over that would push the next person to drop the screen from the audit instead of looking at it.
 * The legacy pages still measure both regions, so a selector that stops matching still fails there.
 */
async function spacingPass(page, options = {}) {
  const { targets: passedTargets, contentRegionsOptional = false } = Array.isArray(options)
    ? { targets: options }
    : options;
  const base = passedTargets ?? SPACING_TARGETS;
  const targets = contentRegionsOptional
    ? base.map((target) => (CONTENT_REGIONS.has(target.region) ? { ...target, optional: true } : target))
    : base;
  return page.evaluate(
    ({ targets, scale }) => {
      const px = (value) => Math.round(Number.parseFloat(value) || 0);
      const found = [];
      const missing = [];
      for (const target of targets) {
        // Every match, not just the first: the sign-in form has two fields and both are measured.
        const elements = Array.from(document.querySelectorAll(target.selector));
        if (elements.length === 0) {
          if (!target.optional) missing.push(target.region);
          continue;
        }
        for (const [index, element] of elements.entries()) {
        const style = getComputedStyle(element);
        const values = {
          'padding-top': px(style.paddingTop),
          'padding-right': px(style.paddingRight),
          'padding-bottom': px(style.paddingBottom),
          'padding-left': px(style.paddingLeft),
          'margin-top': px(style.marginTop),
          'margin-right': px(style.marginRight),
          'margin-bottom': px(style.marginBottom),
          'margin-left': px(style.marginLeft),
        };
        if (style.display.includes('flex') || style.display.includes('grid')) {
          values.gap = px(style.rowGap);
        }
        const offScale = Object.entries(values)
          .filter(([, value]) => !scale.includes(value))
          .map(([property, value]) => ({ property, value }));
        found.push({
          region: target.region,
          elementIndex: elements.length > 1 ? index + 1 : undefined,
          selector: target.selector,
          optional: Boolean(target.optional),
          values,
          offScale,
        });
        }
      }
      return { found, missing };
    },
    { targets, scale: SPACING_SCALE },
  );
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(String(error).slice(0, 200)));

  // The login screen is audited signed out, so it gets its own page.
  const record = { generatedAt: new Date().toISOString(), appUrl: APP_URL, publicRoutes: [], routes: [], routesSkipped: [], apps: [], appsSkipped: [], appsSessions: [], appsRouteFailures: [], login: null, dialogs: [], kanban: null, reducedMotion: null };

  const loginPage = await browser.newPage();
  await loginPage.setViewport({ width: 1440, height: 900 });
  await loginPage.goto(APP_URL + '/', { waitUntil: 'networkidle2' });
  await loginPage.evaluate(() => {
    localStorage.removeItem('aqarcode_crm_locale');
    localStorage.removeItem('aqar.theme');
    document.cookie = 'aqar_theme=; path=/; max-age=0';
  });
  await loginPage.reload({ waitUntil: 'networkidle2' });
  await loginPage.waitForSelector('input[type=email]', { timeout: 30000 });
  const loginAxe = await runAxe(loginPage);
  const loginSpacing = await spacingPass(loginPage, AUTH_SPACING_TARGETS);
  const loginKeyboard = await keyboardWalk(loginPage);
  const loginOverflow = [];
  for (const width of WIDTHS) loginOverflow.push(await overflowAt(loginPage, width));
  await loginPage.setViewport({ width: 1440, height: 900 });
  await shoot(loginPage, 'login', 'rtl');
  record.login = {
    axe: loginAxe,
    keyboard: loginKeyboard,
    overflow: loginOverflow,
    unnamed: await accessibilityTree(loginPage),
    leaks: await translationLeaks(loginPage, NAMESPACES),
  };
  await loginPage.close();

  // Public/legal pages run outside AuthProvider and are Arabic/RTL today. Audit every public
  // route at the full viewport matrix and exercise the public mobile navigation as a dialog.
  const publicPage = await browser.newPage();
  await publicPage.setViewport({ width: 1440, height: 900 });
  await publicPage.goto(APP_URL + PUBLIC_ROUTES[0].path, { waitUntil: 'networkidle2' });
  await setLocale(publicPage, 'ar');
  await publicPage.reload({ waitUntil: 'networkidle2' });
  for (const route of PUBLIC_ROUTES) {
    await publicPage.setViewport({ width: 1440, height: 900 });
    await openRoute(publicPage, route.path);
    const axe = await runAxe(publicPage);
    const overflow = [];
    for (const width of WIDTHS) overflow.push(await overflowAt(publicPage, width));
    await publicPage.setViewport({ width: 1440, height: 900 });
    const keyboard = await keyboardWalk(publicPage);
    const unnamed = await accessibilityTree(publicPage);
    const targets = await smallTargets(publicPage);
    const leaks = await translationLeaks(publicPage, NAMESPACES);
    await shoot(publicPage, slug(route.name), 'rtl');
    record.publicRoutes.push({
      name: `${route.name} (ar/RTL)`,
      path: route.path,
      axe,
      overflow,
      keyboard,
      unnamed,
      smallTargets: targets,
      leaks,
    });
    process.stdout.write(`audited public ${route.name} (ar/RTL)\n`);
  }
  await publicPage.setViewport({ width: 375, height: 900 });
  await openRoute(publicPage, '/privacy-policy');
  record.dialogs.push(await dialogPass(publicPage, 'فتح القائمة'));
  await publicPage.close();

  const token = await emulatorToken();
  const companyId = await firstCompanyId(token);
  const competitorId = await firstCompetitorId(token);
  await signInThroughTheForm(page);

  for (const route of ROUTES) {
    if (route.path.includes(':competitorId') && !competitorId) {
      record.routesSkipped.push({ name: route.name, path: route.path, reason: 'no competitor in the rig workspace' });
      process.stdout.write(`skipped ${route.name}: no competitor in the rig workspace\n`);
      continue;
    }
    const url = routeUrl(route.path, { companyId, competitorId });
    await page.setViewport({ width: 1440, height: 900 });
    await openRoute(page, url);
    const axe = await runAxe(page);
    const overflow = [];
    for (const width of WIDTHS) overflow.push(await overflowAt(page, width));
    await page.setViewport({ width: 1440, height: 900 });
    await sleep(300);
    const keyboard = await keyboardWalk(page);
    const unnamed = await accessibilityTree(page);
    const targets = await smallTargets(page);
    const leaks = await translationLeaks(page, NAMESPACES);
    await shoot(page, slug(route.name), 'rtl');
    record.routes.push({ name: route.name, path: url, core: Boolean(route.core), axe, overflow, keyboard, unnamed, smallTargets: targets, leaks });
    process.stdout.write(`audited ${route.name}\n`);
  }

  // English, left to right, on the screens a client opens first.
  for (const route of ROUTES.filter((item) => item.core)) {
    await setLocale(page, 'en');
    await page.setViewport({ width: 1440, height: 900 });
    await openRoute(page, routeUrl(route.path, { companyId, competitorId }));
    const axe = await runAxe(page);
    const overflow = [];
    for (const width of WIDTHS) overflow.push(await overflowAt(page, width));
    await page.setViewport({ width: 1440, height: 900 });
    await shoot(page, slug(route.name), 'ltr');
    record.routes.push({
      name: `${route.name} (en/LTR)`,
      path: route.path,
      core: true,
      axe,
      overflow,
      keyboard: await keyboardWalk(page),
      unnamed: await accessibilityTree(page),
      smallTargets: await smallTargets(page),
      leaks: await translationLeaks(page, NAMESPACES),
    });
    process.stdout.write(`audited ${route.name} in English\n`);
  }
  await setLocale(page, 'ar');

  // Light theme, contrast included: the same core screens again.
  await setTheme(page, 'light');
  for (const route of ROUTES.filter((item) => item.core)) {
    await page.setViewport({ width: 1440, height: 900 });
    await openRoute(page, routeUrl(route.path, { companyId, competitorId }));
    const axe = await runAxe(page);
    const overflow = [];
    for (const width of WIDTHS) overflow.push(await overflowAt(page, width));
    await page.setViewport({ width: 1440, height: 900 });
    const keyboard = await keyboardWalk(page);
    record.routes.push({
      name: `${route.name} (light)`,
      path: route.path,
      core: true,
      axe,
      overflow,
      keyboard,
      unnamed: await accessibilityTree(page),
      smallTargets: await smallTargets(page),
      leaks: await translationLeaks(page, NAMESPACES),
    });
    process.stdout.write(`audited ${route.name} in light theme\n`);
  }
  await setTheme(page, 'dark');

  record.spacing = {
    scale: SPACING_SCALE,
    targets: SPACING_TARGETS.map(({ region, optional }) => ({ region, optional: Boolean(optional) })),
    authTargets: AUTH_SPACING_TARGETS.map(({ region }) => ({ region, optional: false })),
    legacy: await spacingPass(page),
    auth: loginSpacing,
    apps: [],
  };

  // Extracted apps, one page per app so the legacy session, locale and theme are untouched. The
  // app's own routes are audited with the same passes and recorded in the same shape; a missing
  // base URL skips the app and says so, which is not a pass and not a failure.
  for (const app of configuredApps()) {
    if (!app.baseUrl) {
      record.appsSkipped.push({ app: app.name, reason: 'no A11Y_APP_URL configured' });
      process.stdout.write(`skipped app ${app.name}: no base URL configured\n`);
      continue;
    }
    const appPage = await browser.newPage();
    await appPage.setViewport({ width: 1440, height: 900 });

    // One route, on a page that already carries whatever session this app needs. Extracted so the
    // signed-out screen and the screens behind it run the identical passes: the only difference
    // between them is whether a session exists, and that is decided before the route opens.
    const auditAppRoute = async (route) => {
      await appPage.setViewport({ width: 1440, height: 900 });
      const requestedUrl = new URL(route.path, app.baseUrl).toString();
      const response = await appPage.goto(requestedUrl, { waitUntil: 'networkidle2' });
      const renderedState = await appPage.evaluate(() => ({
        finalUrl: location.href,
        mainCount: document.querySelectorAll('main').length,
        hasLoginForm: Boolean(document.querySelector('input[type="email"]') && document.querySelector('input[type="password"]')),
        hasLoading: Boolean(document.querySelector('[aria-busy="true"], [role="progressbar"], [data-a11y-loading="true"]')),
        bodyText: (document.body?.innerText ?? '').slice(0, 800),
      }));
      const renderFailure = appRouteRenderFailure({
        status: response?.status() ?? null,
        requestedUrl,
        expectedPath: route.path,
        signedOut: Boolean(route.signedOut),
        publicPage: Boolean(route.publicPage),
        ...renderedState,
      });
      if (renderFailure) {
        record.appsRouteFailures.push({
          app: app.name,
          path: route.path,
          finalUrl: renderedState.finalUrl,
          reason: renderFailure,
        });
        process.stdout.write(`failed app route ${app.name} ${route.path}: ${renderFailure}\n`);
        return;
      }
      const vitals = await webVitals(appPage);
      const axe = await runAxe(appPage);
      const overflow = [];
      for (const width of WIDTHS) overflow.push(await overflowAt(appPage, width));
      await appPage.setViewport({ width: 1440, height: 900 });
      const keyboard = await keyboardWalk(appPage);
      const unnamed = await accessibilityTree(appPage);
      const targets = await smallTargets(appPage);
      const leaks = await translationLeaks(appPage, NAMESPACES);
      // Public auth routes intentionally render outside the authenticated shell. Audit their
      // accessibility and responsive behavior, and measure app-shell spacing only after a session exists.
      if (!renderedState.hasLoginForm && !route.publicPage) {
        record.spacing.apps.push({ app: app.name, path: route.path, ...(await spacingPass(appPage, { contentRegionsOptional: true })) });
      } else {
        // Loud on purpose. A signed-out route has no shell to measure, so skipping the pass is
        // honest; a page that should have a shell and rendered a login form instead would lose
        // the measurement silently, which is the failure this must never hide. The annotation
        // shows in the run summary and the record carries it beside the measurements.
        const reason = `${route.publicPage ? 'public page' : 'signed-out route'}, no app shell to measure`;
        const note = `skipped the shell pass on ${app.name} ${route.path}: ${reason}`;
        record.spacing.skipped = [...(record.spacing.skipped ?? []), { app: app.name, path: route.path, reason }];
        process.stdout.write(`::warning::${note}\n`);
      }
      await shoot(appPage, slug(route.name), 'rtl');
      record.apps.push({
        app: app.name,
        name: route.name,
        path: route.path,
        finalUrl: renderedState.finalUrl,
        baseUrl: app.baseUrl,
        core: Boolean(route.core),
        signedOut: Boolean(route.signedOut),
        signedIn: !route.signedOut,
        vitals,
        axe,
        overflow,
        keyboard,
        unnamed,
        smallTargets: targets,
        leaks,
      });
      process.stdout.write(
        `audited ${route.signedOut ? 'signed-out screen' : 'signed-in screen'} ${app.name} ${route.path}\n`,
      );
    };

    try {
      // The signed-out screens first, on a page with no session: a sign-in screen is only the
      // sign-in screen before anyone has signed in.
      for (const route of app.routes.filter((item) => item.signedOut)) await auditAppRoute(route);

      // Then the session, then the screens behind it. A sign-in that does not take is recorded
      // against every route it was meant to unlock, so the coverage gate fails and names it. The
      // alternative - opening each route anyway - measures the sign-in screen once per route and
      // reports the app as covered, which is the failure this pass exists to stop.
      const signedInRoutes = app.routes.filter((item) => !item.signedOut);
      if (signedInRoutes.length > 0) {
        const failure = app.signInPath
          ? await signInToApp(appPage, {
              baseUrl: app.baseUrl,
              loginPath: app.signInPath,
              email: EMAIL,
              password: PASSWORD,
            })
          : `no sign-in route declared: set A11Y_APP_SIGNIN_${app.slug} so the audit can reach the screens behind the sign-in screen, or declare the route signed-out`;
        record.appsSessions.push({
          app: app.name,
          loginPath: app.signInPath || null,
          signedIn: failure === null,
          ...(failure ? { reason: failure } : {}),
        });
        if (failure) {
          for (const route of signedInRoutes) {
            record.appsRouteFailures.push({
              app: app.name,
              path: route.path,
              finalUrl: appPage.url(),
              reason: `not audited, the app session was not established: ${failure}`,
            });
            process.stdout.write(`failed app route ${app.name} ${route.path}: ${failure}\n`);
          }
        } else {
          process.stdout.write(`submitted the sign-in form on ${app.name} at ${app.signInPath}\n`);
          for (const route of signedInRoutes) await auditAppRoute(route);
        }
      }
    } finally {
      await appPage.close();
    }
  }

  // Dialogs and drawers.
  await openRoute(page, '/');
  record.dialogs.push(await dialogPass(page, 'إضافة سريعة'));
  await openRoute(page, '/companies');
  record.dialogs.push(await dialogPass(page, 'إضافة شركة'));

  record.kanban = await kanbanKeyboardPass(page);
  record.reducedMotion = await reducedMotionPass(page);
  record.consoleErrors = consoleErrors;

  await browser.close();

  await mkdir(path.dirname(OUT_JSON), { recursive: true });
  await writeFile(OUT_JSON, JSON.stringify(record, null, 2));
  const summary = summarize(record);
  await writeFile(OUT_JSON.replace(/\.json$/, '.md'), renderMarkdown(record, summary));
  console.log(JSON.stringify(summary, null, 2));

  // The artifact is written before the gate decides, so a failing run still leaves the evidence that
  // explains it. One gate decides, in gate.mjs: the findings threshold and the coverage question
  // together, so a run cannot be green because it opened nothing. tests/a11y-gate.test.ts pins both.
  // This used to run twice - evaluateGate here and a second, differently shaped coverage check
  // below it - which printed the coverage twice and let the two disagree.
  const gate = evaluateGate({ record, excluded: parseExclusions(process.env.A11Y_APP_EXCLUDE) });
  console.log(gate.lines.join('\n'));
  if (!gate.ok) {
    console.error('a11y gate: FAILED');
    process.exitCode = 1;
  }
}

function summarize(record) {
  const serious = (route) => route.axe.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical');
  const all = [...record.publicRoutes, ...record.routes, ...(record.apps ?? []), ...(record.login ? [{ name: 'Login', ...record.login }] : [])];
  return {
    routesAudited: all.length,
    seriousViolations: all.reduce((total, route) => total + serious(route).length, 0),
    violationsByRule: Object.entries(
      all.reduce((acc, route) => {
        for (const item of serious(route)) acc[item.id] = (acc[item.id] ?? 0) + 1;
        return acc;
      }, {}),
    ).map(([rule, routes]) => ({ rule, routes })),
    overflowRoutes: all.filter((route) => (route.overflow ?? []).some((item) => item.overflow > 1)).map((route) => route.name),
    unnamedControls: all.reduce((total, route) => total + (route.unnamed ?? []).length, 0),
    focusStopsWithoutRing: all.reduce((total, route) => total + (route.keyboard?.noRing?.length ?? 0), 0),
    smallTargets: all.reduce((total, route) => total + (route.smallTargets?.length ?? 0), 0),
    translationLeaks: all.reduce((total, route) => total + (route.leaks ?? []).filter((leak) => leak.kind === 'translation-key').length, 0),
    dottedIdentifiers: all.reduce((total, route) => total + (route.leaks ?? []).filter((leak) => leak.kind === 'dotted-identifier').length, 0),
    appsAudited: (record.apps ?? []).length,
    appsSignedIn: (record.apps ?? []).filter((item) => item.signedIn).map((item) => item.app),
    appsSessions: (record.appsSessions ?? []).map((item) => ({ app: item.app, loginPath: item.loginPath, signedIn: item.signedIn, reason: item.reason })),
    appsSkipped: (record.appsSkipped ?? []).map((item) => item.app),
    appsRouteFailures: (record.appsRouteFailures ?? []).map((item) => ({ app: item.app, path: item.path, reason: item.reason })),
    routesSkipped: (record.routesSkipped ?? []).map((item) => item.name),
  };
}

function renderMarkdown(record, summary) {
  const lines = [];
  lines.push('# Accessibility and responsive audit', '');
  lines.push(`Generated ${record.generatedAt} by \`scripts/a11y/audit.mjs\` against ${record.appUrl}.`);
  lines.push('', '## Summary', '');
  lines.push(`- Screens audited: ${summary.routesAudited}`);
  lines.push(`- Serious or critical axe findings: ${summary.seriousViolations}`);
  lines.push(`- Screens with page-level horizontal overflow: ${summary.overflowRoutes.length ? summary.overflowRoutes.join(', ') : 'none'}`);
  lines.push(`- Interactive nodes with no accessible name: ${summary.unnamedControls}`);
  lines.push(`- Tab stops drawing no focus ring: ${summary.focusStopsWithoutRing}`);
  lines.push(`- Targets under 24x24: ${summary.smallTargets}`);
  lines.push(`- Rendered translation keys: ${summary.translationLeaks}`);
  lines.push(`- Dotted identifiers that are not keys: ${summary.dottedIdentifiers}`);
  lines.push(
    `- Screens skipped: ${(summary.routesSkipped ?? []).length ? summary.routesSkipped.join(', ') : 'none'}`,
  );
  lines.push('', '## Per screen', '');
  lines.push('| Screen | axe serious/critical | axe total | overflow | no focus ring | unnamed | small targets |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const route of [...record.publicRoutes, ...record.routes, ...(record.apps ?? []), { name: 'Login', ...record.login }]) {
    const serious = route.axe.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical').length;
    const overflow = (route.overflow ?? []).filter((item) => item.overflow > 1).map((item) => `${item.width}px`);
    lines.push(
      `| ${route.name} | ${serious} | ${route.axe.violations.length} | ${overflow.join(', ') || 'none'} | ${route.keyboard?.noRing?.length ?? 0} | ${(route.unnamed ?? []).length} | ${(route.smallTargets ?? []).length} |`,
    );
  }
  lines.push('', '## Violations', '');
  const seen = new Set();
  for (const route of [...record.publicRoutes, ...record.routes, ...(record.apps ?? []), { name: 'Login', ...record.login }]) {
    for (const item of route.axe.violations) {
      const key = `${route.name}|${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`### ${item.id} (${item.impact ?? 'n/a'}) on ${route.name}`, '', item.help, '');
      for (const node of item.nodes.slice(0, 4)) lines.push(`- \`${node.target}\`${node.summary ? `: ${node.summary.replace(/\n/g, ' ')}` : ''}`);
      lines.push('');
    }
  }
  lines.push('## Dialogs', '');
  for (const dialog of record.dialogs) lines.push(`- ${JSON.stringify(dialog)}`);
  lines.push('', '## Kanban without a drag', '', JSON.stringify(record.kanban, null, 2));
  lines.push('', '## Reduced motion', '', JSON.stringify(record.reducedMotion, null, 2));
  if ((record.apps ?? []).length || (record.appsSkipped ?? []).length || (record.appsSessions ?? []).length || (record.appsRouteFailures ?? []).length) {
    lines.push('', '## Extracted apps', '');
    for (const item of record.apps ?? []) {
      lines.push(
        `- audited ${item.name} at ${item.baseUrl}${item.signedOut ? ' (signed-out screen)' : item.signedIn ? ' (signed in)' : ''}`,
      );
    }
    for (const item of record.appsSessions ?? []) {
      lines.push(
        `- session for ${item.app}: ${item.signedIn ? 'sign-in accepted' : 'sign-in refused'} at ${item.loginPath ?? 'no sign-in route declared'}${item.reason ? ` - ${item.reason}` : ''}`,
      );
    }
    for (const item of record.appsSkipped ?? []) lines.push(`- skipped ${item.app}: ${item.reason}`);
    for (const item of record.appsRouteFailures ?? []) lines.push(`- failed ${item.app} ${item.path}: ${item.reason} (final URL: ${item.finalUrl})`);
  }
  const measured = (record.apps ?? []).filter((item) => item.vitals);
  if (measured.length) {
    lines.push('', '## Loading', '');
    lines.push('Layout shift is good at 0.1 or less. The paint time comes from a development server, so read it against the other rows and not as a production number.', '');
    lines.push('| Screen | Layout shift | Largest paint (ms) | Painted element |', '| --- | --- | --- | --- |');
    for (const item of measured) lines.push(`| ${item.name} | ${item.vitals.cls} | ${item.vitals.lcpMs ?? 'n/a'} | ${item.vitals.lcpElement ?? 'n/a'} |`);
  }
  lines.push('', '## Screens', '', `JPEGs at 1440 and 375 in \`${SHOTS_DIR}\`, RTL and LTR.`);
  return lines.join('\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});