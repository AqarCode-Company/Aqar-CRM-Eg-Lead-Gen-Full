/**
 * Layout probe for apps/crm-sales, on a production build.
 *
 * It prints numbers and nothing else: no assertions, no pass/fail. The point is for a reader to see
 * what the browser computed on the route, so a layout claim can be settled by measurement instead of
 * by eye. Every value is read from the live DOM at the width the caller asked for.
 *
 * It answers, in one run:
 *   1. the double render - how many `.crm-record-stack` nodes exist and what their display is
 *   2. the toolbar over the table header - the filter bar's box against the sticky `thead` box
 *   3. footer clipping - the last card's bottom against the footer's top, and the scroll overflow
 *   5. the empty header box - the header's own box and its children, with their text lengths
 *   7. row heights - every body row's height, and the min/max/spread
 *
 * Usage, from the repository root, against a running production build:
 *
 *   node e2e/next/probe-crm-layout.mjs --base http://127.0.0.1:3101 --email <e2e email> --password <password>
 *
 *   # or, without signing in, on a route that needs no session:
 *   node e2e/next/probe-crm-layout.mjs --base http://127.0.0.1:3101 --route /companies --signed-out
 *
 * Options:
 *   --base       origin of the app (required)
 *   --routes     comma-separated paths (default: every crm-sales workspace route)
 *   --widths     comma-separated viewport widths (default: 1440,390)
 *   --email      sign-in email; omit together with --password to probe signed out
 *   --password   sign-in password
 *   --signed-out probe without signing in (routes will render the sign-in screen)
 *   --json       print one JSON object instead of the readable table
 *
 * It imports Playwright from the repository's own devDependency, so it runs inside the harness
 * image that already has a browser. It does not start or stop the app.
 */
import { chromium } from '@playwright/test';

const DEFAULT_ROUTES = [
  '/',
  '/prospects',
  '/companies',
  '/companies/[id]',
  '/contacts',
  '/opportunities',
  '/follow-ups',
  '/activities',
];

function parseArgs(argv) {
  const args = { widths: [1440, 390], routes: DEFAULT_ROUTES, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = argv[i + 1];
    if (flag === '--base') { args.base = next; i += 1; }
    else if (flag === '--routes') { args.routes = next.split(',').map((r) => r.trim()).filter(Boolean); i += 1; }
    else if (flag === '--widths') { args.widths = next.split(',').map(Number).filter(Boolean); i += 1; }
    else if (flag === '--email') { args.email = next; i += 1; }
    else if (flag === '--password') { args.password = next; i += 1; }
    else if (flag === '--signed-out') { args.signedOut = true; }
    else if (flag === '--json') { args.json = true; }
  }
  if (!args.base) throw new Error('--base is required, e.g. --base http://127.0.0.1:3101');
  return args;
}

/**
 * One measurement pass, in the page. Kept as one function so the whole probe is a single round trip
 * and every number is read from the same layout, not from several frames apart.
 */
function measure() {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      left: Math.round(r.left),
      right: Math.round(r.right),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  };
  const style = (el) => {
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      display: s.display,
      position: s.position,
      zIndex: s.zIndex,
      paddingBlockEnd: s.paddingBlockEnd,
      marginBlockEnd: s.marginBlockEnd,
    };
  };

  const recordStacks = Array.from(document.querySelectorAll('.crm-record-stack'));
  const tableWorkspaces = Array.from(document.querySelectorAll('.crm-table-workspace'));
  const filterBar = document.querySelector('.crm-filter-grid, .crm-toolbar, .crm-filter-search');
  const thead = document.querySelector('.crm-table-workspace thead');
  const footer = document.querySelector('.crm-shell-footer');
  const scroller = document.querySelector('main.crm-shell-scroll');
  const rows = Array.from(document.querySelectorAll('.crm-table-workspace tbody tr'));
  const rowHeights = rows.map((row) => Math.round(row.getBoundingClientRect().height));
  const content = document.querySelector('.crm-route-content');
  const lastContentChild = content ? content.lastElementChild : null;
  const header = document.querySelector('.crm-shell-header');
  const headerChildren = header
    ? Array.from(header.children).map((child) => ({
        tag: child.tagName.toLowerCase(),
        className: String(child.className).slice(0, 120),
        box: box(child),
        textLength: (child.textContent || '').trim().length,
        style: style(child),
      }))
    : [];

  // Controls, grouped by the height the browser actually gave them.
  const controlHeights = {};
  for (const el of Array.from(document.querySelectorAll('main input, main select, main button'))) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const kind = el.tagName.toLowerCase() + (el.getAttribute('type') ? `[${el.getAttribute('type')}]` : '');
    const height = Math.round(r.height);
    const key = `${kind} ${height}px`;
    controlHeights[key] = (controlHeights[key] || 0) + 1;
  }

  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    doubleRender: {
      recordStackCount: recordStacks.length,
      recordStackDisplays: recordStacks.map((el) => getComputedStyle(el).display),
      recordStackBox: box(recordStacks[0] ?? null),
      tableWorkspaceCount: tableWorkspaces.length,
      tableWorkspaceDisplays: tableWorkspaces.map((el) => getComputedStyle(el).display),
    },
    toolbarOverTableHead: {
      filterBarBox: box(filterBar),
      filterBarStyle: style(filterBar),
      theadBox: box(thead),
      theadStyle: style(thead),
      // Positive means a gap; negative means the toolbar sits over the header row by that many px.
      gapPx: box(filterBar) && box(thead) ? box(thead).top - box(filterBar).bottom : null,
    },
    footerClipping: {
      footerBox: box(footer),
      footerStyle: style(footer),
      scrollerClientHeight: scroller ? scroller.clientHeight : null,
      scrollerScrollHeight: scroller ? scroller.scrollHeight : null,
      contentBox: box(content),
      contentStyle: style(content),
      lastChildBox: box(lastContentChild),
      // Positive means the last content element is cut by the footer by that many px.
      clippedByFooterPx:
        box(lastContentChild) && box(footer) ? box(lastContentChild).bottom - box(footer).top : null,
    },
    header: {
      headerBox: box(header),
      headerStyle: style(header),
      children: headerChildren,
    },
    rows: {
      count: rowHeights.length,
      heights: rowHeights,
      min: rowHeights.length ? Math.min(...rowHeights) : null,
      max: rowHeights.length ? Math.max(...rowHeights) : null,
      spread: rowHeights.length ? Math.max(...rowHeights) - Math.min(...rowHeights) : null,
    },
    controls: controlHeights,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const results = [];

  for (const width of args.widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'ar-EG' });
    const page = await context.newPage();

    if (!args.signedOut && args.email && args.password) {
      await page.goto(`${args.base}/login`);
      await page.locator('input[type=email]').fill(args.email);
      await page.locator('input[type=password]').fill(args.password);
      await page.locator('button[type=submit]').click();
      await page.locator('input[type=email]').waitFor({ state: 'detached', timeout: 60_000 });
    }

    for (const route of args.routes) {
      const url = route.includes('[id]')
        ? await firstCompanyUrl(page, args.base)
        : `${args.base}${route}`;
      if (!url) {
        results.push({ width, route, skipped: 'no company row to open' });
        continue;
      }
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      const measured = await page.evaluate(measure);
      results.push({ width, route, ...measured });
    }

    await context.close();
  }

  await browser.close();

  if (args.json) {
    process.stdout.write(JSON.stringify(results, null, 2) + '\n');
    return;
  }
  print(results);
}

/** The detail route needs a real id: take the first row the directory renders. */
async function firstCompanyUrl(page, base) {
  await page.goto(`${base}/companies`);
  await page.waitForLoadState('networkidle');
  // The directory opens a company through a button callback, not a link, so the probe clicks the
  // first row and reads the URL the app navigates to.
  const firstRow = page.locator('.crm-table-workspace tbody button, .crm-record-stack button').first();
  if ((await firstRow.count()) === 0) return null;
  await firstRow.click();
  await page.waitForURL(/\/companies\/[^/]+$/, { timeout: 30_000 });
  return page.url();
}

function print(results) {
  const line = '-'.repeat(78);
  for (const result of results) {
    process.stdout.write(`\n${line}\n${result.width}px  ${result.route}\n${line}\n`);
    if (result.skipped) {
      process.stdout.write(`  skipped: ${result.skipped}\n`);
      continue;
    }
    const d = result.doubleRender;
    process.stdout.write(
      `  double render     record-stack: ${d.recordStackCount} node(s) display=${JSON.stringify(d.recordStackDisplays)}` +
        ` | table-workspace: ${d.tableWorkspaceCount} display=${JSON.stringify(d.tableWorkspaceDisplays)}\n`,
    );
    const t = result.toolbarOverTableHead;
    process.stdout.write(
      `  toolbar/thead     filter ${JSON.stringify(t.filterBarBox)} position=${t.filterBarStyle?.position} z=${t.filterBarStyle?.zIndex}` +
        ` | thead ${JSON.stringify(t.theadBox)} position=${t.theadStyle?.position} z=${t.theadStyle?.zIndex}` +
        ` | gap=${t.gapPx}px (negative = overlap)\n`,
    );
    const f = result.footerClipping;
    process.stdout.write(
      `  footer            footer top=${f.footerBox?.top} | last content bottom=${f.lastChildBox?.bottom}` +
        ` | clipped=${f.clippedByFooterPx}px (positive = cut) | route padding-block-end=${f.contentStyle?.paddingBlockEnd}` +
        ` | scroll ${f.scrollerClientHeight}/${f.scrollerScrollHeight}\n`,
    );
    process.stdout.write(
      `  header            box=${JSON.stringify(result.header.headerBox)}\n` +
        result.header.children
          .map((c) => `                    <${c.tag}> h=${c.box?.height} text=${c.textLength} class="${c.className}"`)
          .join('\n') +
        '\n',
    );
    process.stdout.write(
      `  rows              count=${result.rows.count} min=${result.rows.min} max=${result.rows.max} spread=${result.rows.spread} heights=${JSON.stringify(result.rows.heights)}\n`,
    );
    process.stdout.write(
      `  control heights   ${Object.entries(result.controls).map(([k, v]) => `${k}×${v}`).join(', ') || 'none'}\n`,
    );
  }
}

await main();
