import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const distDir = path.resolve('dist');
const requiredPublicFiles = [
  'index.html',
  'favicon.ico',
  'favicon.svg',
  'apple-touch-icon.png',
  'manifest.webmanifest',
  'robots.txt',
  'sitemap.xml',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(absolutePath));
    else files.push(absolutePath);
  }
  return files;
}

function assertIncludes(source, expected, message) {
  if (!source.includes(expected)) throw new Error(message);
}

await stat(distDir).catch(() => {
  throw new Error('Production output directory "dist" does not exist. Run the Vite build first.');
});

for (const relativePath of requiredPublicFiles) {
  await stat(path.join(distDir, relativePath)).catch(() => {
    throw new Error('Missing required production asset: dist/' + relativePath);
  });
}

const legalConfig = await readFile(path.resolve('packages/ui/src/legal/legalConfig.ts'), 'utf8');
const siteUrl = legalConfig.match(/appUrl:\s*'([^']+)'/)?.[1]?.replace(/\/$/, '');
if (!siteUrl) throw new Error('Cannot verify public SEO routes without LEGAL.appUrl.');

const publicSeoRoutes = [
  {
    path: 'privacy-policy/index.html',
    canonical: siteUrl + '/privacy-policy',
    title: 'سياسة الخصوصية | AqarCode CRM',
    indexable: true,
  },
  {
    path: 'terms/index.html',
    canonical: siteUrl + '/terms',
    title: 'شروط الاستخدام | AqarCode CRM',
    indexable: true,
  },
  {
    path: 'data-deletion/index.html',
    canonical: siteUrl + '/data-deletion',
    title: 'حذف البيانات | AqarCode CRM',
    indexable: true,
  },
  {
    path: 'data-deletion/confirmed/index.html',
    canonical: siteUrl + '/data-deletion/confirmed',
    title: 'تأكيد طلب حذف البيانات | AqarCode CRM',
    indexable: false,
  },
];

for (const route of publicSeoRoutes) {
  const html = await readFile(path.join(distDir, route.path), 'utf8');
  assertIncludes(
    html,
    '<link rel="canonical" href="' + route.canonical + '" />',
    'Missing or incorrect canonical URL in dist/' + route.path,
  );
  if ((html.match(/<link\s+rel="canonical"/gi) ?? []).length !== 1) {
    throw new Error('Each public route must contain exactly one canonical link: dist/' + route.path);
  }
  assertIncludes(
    html,
    '<meta property="og:url" content="' + route.canonical + '" />',
    'Missing or incorrect Open Graph URL in dist/' + route.path,
  );
  assertIncludes(
    html,
    '<meta property="og:type" content="website" />',
    'Missing Open Graph type in dist/' + route.path,
  );
  assertIncludes(
    html,
    '<meta property="og:locale" content="ar_EG" />',
    'Missing Open Graph locale in dist/' + route.path,
  );
  assertIncludes(
    html,
    '<meta name="twitter:card" content="summary" />',
    'Missing Twitter card type in dist/' + route.path,
  );
  assertIncludes(
    html,
    '<title>' + route.title + '</title>',
    'Missing or incorrect title in dist/' + route.path,
  );

  const description = html.match(/<meta name="description" content="([^"]+)"/i)?.[1];
  if (!description?.trim()) throw new Error('Missing meta description in dist/' + route.path);

  const robotsValue = html.match(/<meta name="robots" content="([^"]+)"/i)?.[1] ?? '';
  if (route.indexable && !robotsValue.startsWith('index, follow')) {
    throw new Error('Indexable public page is not explicitly indexable: dist/' + route.path);
  }
  if (!route.indexable && robotsValue !== 'noindex, nofollow') {
    throw new Error('Sensitive confirmation page must remain noindex: dist/' + route.path);
  }

  for (const [label, pattern] of [
    ['Open Graph title', /<meta property="og:title" content="([^"]+)"/i],
    ['Open Graph description', /<meta property="og:description" content="([^"]+)"/i],
    ['Twitter title', /<meta name="twitter:title" content="([^"]+)"/i],
    ['Twitter description', /<meta name="twitter:description" content="([^"]+)"/i],
  ]) {
    if (!pattern.exec(html)?.[1]?.trim()) {
      throw new Error('Missing ' + label + ' in dist/' + route.path);
    }
  }

  const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (!jsonLdMatch) throw new Error('Missing WebPage JSON-LD in dist/' + route.path);
  let jsonLd;
  try {
    jsonLd = JSON.parse(jsonLdMatch[1]);
  } catch {
    throw new Error('Invalid WebPage JSON-LD in dist/' + route.path);
  }
  if (
    jsonLd['@type'] !== 'WebPage' ||
    jsonLd.url !== route.canonical ||
    !jsonLd.name ||
    jsonLd.inLanguage !== 'ar-EG'
  ) {
    throw new Error('WebPage JSON-LD does not match the route in dist/' + route.path);
  }
}

const privateIndex = await readFile(path.join(distDir, 'index.html'), 'utf8');
if (!/<meta name="robots" content="noindex, nofollow"/i.test(privateIndex)) {
  throw new Error('The authenticated CRM SPA entry point must remain noindex.');
}

const sitemap = await readFile(path.join(distDir, 'sitemap.xml'), 'utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const expectedSitemapUrls = publicSeoRoutes
  .filter((route) => route.indexable)
  .map((route) => route.canonical);
if (
  sitemapUrls.length !== expectedSitemapUrls.length ||
  expectedSitemapUrls.some((url) => !sitemapUrls.includes(url)) ||
  sitemapUrls.some((url) => !expectedSitemapUrls.includes(url))
) {
  throw new Error('Sitemap must contain exactly the three indexable public legal URLs.');
}

const robotsTxt = await readFile(path.join(distDir, 'robots.txt'), 'utf8');
assertIncludes(robotsTxt, 'Disallow: /', 'robots.txt must default-deny crawling.');
assertIncludes(
  robotsTxt,
  'Sitemap: ' + siteUrl + '/sitemap.xml',
  'robots.txt must reference the canonical sitemap.',
);
for (const route of publicSeoRoutes.filter((item) => item.indexable)) {
  const pathname = new URL(route.canonical).pathname;
  assertIncludes(robotsTxt, 'Allow: ' + pathname + '$', 'robots.txt does not explicitly allow ' + pathname);
}
assertIncludes(
  robotsTxt,
  'Disallow: /data-deletion/confirmed',
  'robots.txt must explicitly disallow the deletion confirmation route.',
);

const outputFiles = await walk(distDir);
const textFiles = outputFiles.filter((file) => /\.(?:html|css|js|mjs|json|webmanifest)$/i.test(file));
for (const file of textFiles) {
  const fileContent = await readFile(file, 'utf8');
  if (fileContent.includes('/src/assets/')) {
    throw new Error('Stale source-tree asset URL found in production output: ' + path.relative(distDir, file));
  }
}

const emittedAssets = outputFiles.filter((file) => file.includes(path.sep + 'assets' + path.sep));
if (emittedAssets.length === 0) {
  throw new Error('Vite did not emit any files into dist/assets.');
}

const hashedBundle = emittedAssets.some((file) => /\.[A-Z0-9_-]{6,}\.(?:js|css)$/i.test(path.basename(file)));
if (!hashedBundle) {
  throw new Error('No fingerprinted JavaScript or CSS bundle was found in dist/assets.');
}

console.log(
  'Production asset and SEO verification passed (' +
    requiredPublicFiles.length +
    ' required public files, ' +
    emittedAssets.length +
    ' emitted asset files, ' +
    expectedSitemapUrls.length +
    ' indexable routes).',
);
