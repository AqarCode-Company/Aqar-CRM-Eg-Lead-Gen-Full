import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
const legalConfig = await readFile(path.join(root, 'packages/ui/src/legal/legalConfig.ts'), 'utf8');
const appUrlMatch = legalConfig.match(/appUrl:\s*'([^']+)'/);
const emailMatch = legalConfig.match(/supportEmail:\s*'([^']+)'/);
if (!appUrlMatch) throw new Error('LEGAL.appUrl must be configured before generating public SEO pages.');

const siteUrl = appUrlMatch[1].replace(/\/$/, '');
const parsedSiteUrl = new URL(siteUrl);
if (parsedSiteUrl.protocol !== 'https:') throw new Error('LEGAL.appUrl must use HTTPS.');
const supportEmail = emailMatch?.[1] ?? '';

const pages = [
  {
    path: '/privacy-policy',
    title: 'سياسة الخصوصية | AqarCode CRM',
    description: 'تعرّف على البيانات التي يتعامل معها AqarCode CRM، وكيفية استخدامها وتخزينها وحمايتها وحقوقك في الوصول إليها أو حذفها.',
    name: 'سياسة الخصوصية',
  },
  {
    path: '/terms',
    title: 'شروط الاستخدام | AqarCode CRM',
    description: 'راجع شروط استخدام AqarCode CRM، ومسؤوليات الحساب والمحتوى والتكاملات مع المنصات الخارجية والقانون الواجب التطبيق.',
    name: 'شروط الاستخدام',
  },
  {
    path: '/data-deletion',
    title: 'حذف البيانات | AqarCode CRM',
    description: 'تعرف على كيفية تقديم طلب حذف البيانات المرتبطة بحساب AqarCode CRM، والبيانات التي يشملها الطلب والمدة المتوقعة للتنفيذ.',
    name: 'حذف البيانات',
  },
  {
    path: '/data-deletion/confirmed',
    title: 'تأكيد طلب حذف البيانات | AqarCode CRM',
    description: 'صفحة تأكيد استلام طلب حذف البيانات.',
    name: 'تأكيد طلب حذف البيانات',
    noindex: true,
  },
];

function escapeHtml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function meta(name, content, attribute = 'name') {
  return `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />`;
}

const template = await readFile(path.join(dist, 'index.html'), 'utf8');
for (const page of pages) {
  const canonical = `${siteUrl}${page.path}`;
  const robots = page.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
  const pageHtml = template
    .replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(page.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/i, meta('description', page.description))
    .replace(/<meta name="robots" content="[^"]*"\s*\/>/i, meta('robots', robots))
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/i, meta('og:title', page.title, 'property'))
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/i, meta('og:description', page.description, 'property'))
    .replace(/<meta property="og:type" content="[^"]*"\s*\/>/i, meta('og:type', 'website', 'property'))
    .replace(/<meta name="twitter:card" content="[^"]*"\s*\/>/i, meta('twitter:card', 'summary'))
    .replace('</head>', [
      meta('og:url', canonical, 'property'),
      meta('og:locale', 'ar_EG', 'property'),
      meta('twitter:title', page.title),
      meta('twitter:description', page.description),
      `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
      `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: page.name,
        description: page.description,
        url: canonical,
        inLanguage: 'ar-EG',
        isPartOf: { '@type': 'WebSite', name: 'AqarCode CRM', url: siteUrl },
        ...(supportEmail ? { publisher: { '@type': 'Organization', name: 'AqarCode', email: supportEmail, url: siteUrl } } : {}),
      })}</script>`,
      '</head>',
    ].join('\n'));
  const output = path.join(dist, page.path.slice(1), 'index.html');
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, pageHtml, 'utf8');
}
console.log(`Generated ${pages.length} route-specific public HTML documents plus robots.txt and sitemap.xml from the canonical site configuration.`);

const indexablePaths = pages.filter((page) => !page.noindex).map((page) => page.path);
const robots = [
  'User-agent: *',
  'Disallow: /',
  ...indexablePaths.map((route) => `Allow: ${route}$`),
  'Disallow: /data-deletion/confirmed',
  '',
  `Sitemap: ${siteUrl}/sitemap.xml`,
  '',
].join('\n');
await writeFile(path.join(dist, 'robots.txt'), robots, 'utf8');

const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...indexablePaths.map((route) => `  <url><loc>${siteUrl}${route}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
await writeFile(path.join(dist, 'sitemap.xml'), sitemap, 'utf8');
