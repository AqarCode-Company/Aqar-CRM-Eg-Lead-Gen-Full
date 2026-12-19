#!/usr/bin/env node
/**
 * Seed two invented competitors into the local rig.
 *
 * Screens that read competitor records cannot be photographed against an empty workspace,
 * and an empty-state shot is not proof of anything. This writes two obviously invented
 * records through the app's own create path — the same functions the add dialog calls — so
 * the data is shaped exactly like data a person entered.
 *
 * The two are deliberately different: one classified direct with a website and a full set of
 * services and prices, one classified indirect with no website and a single service, so a
 * table or a card layout has to prove it agrees with itself across unequal rows.
 *
 *   node scripts/seed-competitors.mjs                 # uses the rig on 127.0.0.1
 *   RIG_CDP=9222 RIG_APP=http://127.0.0.1:3000 node scripts/seed-competitors.mjs
 *
 * It drives the running app in the headless browser, because the create functions live in
 * the browser bundle and talk to the app's own API. Nothing outside the local database is
 * touched.
 */
import { writeFileSync } from 'node:fs';

const CDP_PORT = Number(process.env.RIG_CDP ?? 9222);
const APP = process.env.RIG_APP ?? 'http://127.0.0.1:3000';
/** The only project this script will write to. Anything else is not the rig. */
const RIG_PROJECT = process.env.RIG_PROJECT ?? 'demo-aqarcode';
/** The only hosts that can be the rig: a loopback name, nothing else. */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        this.pending.get(msg.id)(msg);
        this.pending.delete(msg.id);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve) => this.pending.set(id, resolve));
  }
  async eval(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.result?.exceptionDetails) {
      throw new Error(JSON.stringify(result.result.exceptionDetails).slice(0, 600));
    }
    return result.result?.result?.value;
  }
}

/** The two records, in the shape the create path expects. Invented, and named so. */
const COMPETITORS = [
  {
    record: {
      nameAr: 'منافس تجريبي — شركة وهمية أ',
      nameEn: 'Rig Sample Direct A',
      displayName: 'منافس تجريبي — شركة وهمية أ',
      competitorType: 'agency',
      classification: 'direct',
      positioning: 'سجل وهمي لفحص الشاشة: تصنيف مباشر، موقع إلكتروني، وخدمات وأسعار.',
      status: 'active',
      city: 'القاهرة',
      countryCode: 'EG',
      website: 'https://rig-sample-a.example.com',
      notes: 'بيانات اختبار محلية. ليست جهة حقيقية.',
    },
    services: [
      {
        nameAr: 'تسويق عقاري متكامل',
        pricingModel: 'percentage',
        deliveryModel: 'retainer',
        markets: ['القاهرة', 'الجيزة'],
        differentiators: 'سجل وهمي: فريق مبيعات داخلي وتغطية للمحافظات.',
        capabilityFlags: { seo: { state: 'yes', note: null }, paid: { state: 'yes', note: null } },
      },
      {
        nameAr: 'إدارة صفحات التواصل',
        pricingModel: 'monthly',
        deliveryModel: 'in_house',
        markets: ['الإسكندرية'],
        differentiators: 'سجل وهمي: إدارة محتوى شهرية.',
        capabilityFlags: {},
      },
    ],
    links: 2,
    prices: [
      { packageName: 'باقة أساسية', amountMin: 15000, amountMax: 15000, currency: 'EGP', billingPeriod: 'monthly', verificationStatus: 'verified' },
      { packageName: 'باقة متقدمة', amountMin: 32000, amountMax: 45000, currency: 'EGP', billingPeriod: 'monthly', verificationStatus: 'verified' },
    ],
  },
  {
    record: {
      nameAr: 'منافس تجريبي — شركة وهمية ب',
      nameEn: 'Rig Sample Indirect B',
      displayName: 'منافس تجريبي — شركة وهمية ب',
      competitorType: 'other',
      classification: 'indirect',
      positioning: 'سجل وهمي لفحص الشاشة: تصنيف غير مباشر وبلا موقع إلكتروني.',
      status: 'active',
      city: 'المنصورة',
      countryCode: 'EG',
      website: null,
      notes: 'بيانات اختبار محلية. ليست جهة حقيقية.',
    },
    services: [
      {
        nameAr: 'تطوير مواقع فقط',
        pricingModel: 'project',
        deliveryModel: 'outsourced',
        markets: [],
        differentiators: null,
        capabilityFlags: { seo: { state: 'no', note: null } },
      },
    ],
    links: 0,
    prices: [{ packageName: 'مشروع واحد', amountMin: 60000, amountMax: 90000, currency: 'EGP', billingPeriod: 'one_time', verificationStatus: 'unverified' }],
  },
];

/**
 * Refuse to run anywhere but the local rig.
 *
 * This script creates records. One wrong environment variable and it would put invented
 * companies into a real CRM, where the names saying "وهمية" would not undo the damage. So it
 * identifies the environment positively and stops: the app has to be on loopback, the auth
 * emulator has to be connected and on loopback, and the project has to be the rig's project.
 * A failed check exits non-zero before anything is written.
 */
function refuse(reason, detail) {
  process.stderr.write(
    'seed-competitors: refusing to run.\n' +
      `  reason: ${reason}\n` +
      (detail ? `  detail: ${detail}\n` : '') +
      `  this script only writes to the local rig: loopback host, auth emulator on loopback,\n` +
      `  and project "${RIG_PROJECT}". It will not touch any other environment.\n`,
  );
  process.exit(1);
}

let appUrl;
try {
  appUrl = new URL(APP);
} catch {
  refuse('RIG_APP is not a URL', APP);
}
if (!LOOPBACK.has(appUrl.hostname)) {
  refuse('the app is not on a loopback host', `${appUrl.hostname} is not the local rig`);
}

const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
if (!page) throw new Error('no page target in the rig browser');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener('open', resolve));
const cdp = new Cdp(ws);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await cdp.send('Page.navigate', { url: `${APP}/competitors` });
await sleep(6000);

// The environment check, in the page, against the app's own configuration. Everything the
// script writes afterwards depends on this having passed.
const identity = await cdp.eval(`(async () => {
  const { auth } = await import('/src/firebase/config.ts');
  const emulator = auth.emulatorConfig ?? null;
  return {
    origin: location.origin,
    projectId: auth.app?.options?.projectId ?? auth.config?.projectId ?? null,
    emulatorHost: emulator?.host ?? null,
    emulatorPort: emulator?.port ?? null,
    hasUser: Boolean(auth.currentUser?.uid),
  };
})()`);

if (!identity || typeof identity !== 'object' || identity.error) {
  refuse('the app did not answer the identity check', JSON.stringify(identity));
}
if (identity.origin !== appUrl.origin) {
  refuse('the page is not the app the script was pointed at', `${identity.origin} vs ${appUrl.origin}`);
}
if (identity.projectId !== RIG_PROJECT) {
  refuse('the project is not the rig project', `${identity.projectId} is not ${RIG_PROJECT}`);
}
if (!identity.emulatorHost || !LOOPBACK.has(identity.emulatorHost)) {
  refuse('the auth emulator is not connected on loopback', `host ${identity.emulatorHost}`);
}
if (!identity.hasUser) {
  refuse('nobody is signed in, so there is no workspace to seed');
}
process.stdout.write(`seed-competitors: rig confirmed (${identity.origin}, project ${identity.projectId}, emulator ${identity.emulatorHost}:${identity.emulatorPort})\n`);

const payload = JSON.stringify(COMPETITORS);
const created = await cdp.eval(`(async () => {
  const service = await import('/src/services/competitorService.ts');
  const { auth } = await import('/src/firebase/config.ts');
  const ownerId = auth.currentUser?.uid;
  if (!ownerId) return { error: 'no signed-in user in the rig browser' };
  const records = ${payload};
  const made = [];
  const existing = new Map((await service.listCompetitors(ownerId, { maxRows: 100 })).map((row) => [row.displayName, row.id]));
  for (const entry of records) {
    if (existing.has(entry.record.displayName)) {
      // Top up each related collection by its natural identity. Re-running this script must
      // not duplicate services, prices, or company links, and must not silently hide failures.
      const knownId = existing.get(entry.record.displayName);
      const detail = await service.getCompetitorDetail(ownerId, knownId);
      let servicesAdded = 0;
      for (const row of entry.services) {
        const alreadyExists = detail.services.some((item) =>
          (item.nameAr ?? '').trim() === (row.nameAr ?? '').trim()
        );
        if (!alreadyExists) {
          await service.addCompetitorService(ownerId, knownId, row, 'rig seed script');
          servicesAdded += 1;
        }
      }
      let pricesAdded = 0;
      for (const row of entry.prices) {
        const alreadyExists = detail.pricingObservations.some((item) =>
          item.packageName === row.packageName &&
          item.amountMin === row.amountMin &&
          item.amountMax === row.amountMax &&
          item.currency === row.currency &&
          item.billingPeriod === row.billingPeriod
        );
        if (!alreadyExists) {
          await service.addPricingObservation(ownerId, knownId, row, 'rig seed script');
          pricesAdded += 1;
        }
      }
      let linksAdded = 0;
      if (entry.links) {
        const crm = await import('/src/services/crmService.ts');
        const list = await crm.listCompaniesPage(ownerId, { page: 1, pageSize: 5, filters: {} });
        const linkedCompanyIds = new Set(detail.companyLinks.map((link) => link.companyId));
        for (const company of (list?.items ?? []).slice(0, entry.links)) {
          if (linkedCompanyIds.has(company.id)) continue;
          await service.linkCompetitorToCompany(ownerId, knownId, company.id, 'other', 'rig seed script');
          linksAdded += 1;
        }
      }
      made.push({
        skipped: entry.record.displayName,
        reason: 'already seeded; missing related rows topped up',
        servicesAdded,
        pricesAdded,
        linksAdded,
      });
      continue;
    }
    const id = await service.createCompetitor(ownerId, entry.record, 'rig seed script');
    for (const row of entry.services) await service.addCompetitorService(ownerId, id, row, 'rig seed script');
    let prices = 0;
    for (const row of entry.prices) {
      await service.addPricingObservation(ownerId, id, row, 'rig seed script');
      prices += 1;
    }
    // Two company links, so the links tab has rows and its table has something to prove.
    let links = 0;
    if (entry.links) {
      const crm = await import('/src/services/crmService.ts');
      const page = await crm.listCompaniesPage(ownerId, { page: 1, pageSize: 5, filters: {} });
      const ids = (page?.items ?? []).slice(0, entry.links).map((row) => row.id);
      for (const companyId of ids) {
        await service.linkCompetitorToCompany(ownerId, id, companyId, 'other', 'rig seed script');
        links += 1;
      }
    }
    made.push({ id, name: entry.record.displayName, services: entry.services.length, prices, links });
  }
  return { made };
})()`);

console.log(JSON.stringify(created, null, 2));
if (created?.made?.length) {
  writeFileSync('/tmp/rig/seed-competitors.json', JSON.stringify(created, null, 2));
  console.log('ids written to /tmp/rig/seed-competitors.json');
}
ws.close();
