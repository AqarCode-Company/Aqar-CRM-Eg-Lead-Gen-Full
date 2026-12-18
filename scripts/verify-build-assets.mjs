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

try {
  await stat(distDir);
} catch {
  throw new Error('Production output directory "dist" does not exist. Run the Vite build first.');
}

for (const relativePath of requiredPublicFiles) {
  try {
    await stat(path.join(distDir, relativePath));
  } catch {
    throw new Error(`Missing required production asset: dist/${relativePath}`);
  }
}


const legalConfig = await readFile(path.resolve('src/legal/legalConfig.ts'), 'utf8');
const siteUrl = legalConfig.match(/appUrl:\s*'([^']+)'/)?.[1]?.replace(/\/$/, '');
if (!siteUrl) throw new Error('Cannot verify public SEO routes without LEGAL.appUrl.');
const publicSeoRoutes = [
  { path: 'privacy-policy/index.html', canonical: `${siteUrl}/privacy-policy`, indexable: true },
  { path: 'terms/index.html', canonical: `${siteUrl}/terms`, indexable: true },
  { path: 'data-deletion/index.html', canonical: `${siteUrl}/data-deletion`, indexable: true },
  { path: 'data-deletion/confirmed/index.html', canonical: `${siteUrl}/data-deletion/confirmed`, indexable: false },
];
for (const route of publicSeoRoutes) {
  const html = await readFile(path.join(distDir, route.path), 'utf8');
  if (!html.includes(`<link rel="canonical" href="${route.canonical}" />`)) {
    throw new Error(`Missing or incorrect canonical URL in dist/${route.path}`);
  }
  if (route.indexable && !/name="robots" content="index, follow/.test(html)) {
    throw new Error(`Indexable public page is not explicitly indexable: dist/${route.path}`);
  }
  if (!route.indexable && !/name="robots" content="noindex, nofollow/.test(html)) {
    throw new Error(`Sensitive confirmation page must remain noindex: dist/${route.path}`);
  }
}
const privateIndex = await readFile(path.join(distDir, 'index.html'), 'utf8');
if (!/name="robots" content="noindex, nofollow/.test(privateIndex)) {
  throw new Error('The authenticated CRM SPA entry point must remain noindex.');
}
const sitemap = await readFile(path.join(distDir, 'sitemap.xml'), 'utf8');
if (sitemap.includes('/data-deletion/confirmed') || sitemap.includes(`${siteUrl}/</loc>`)) {
  throw new Error('Sitemap contains a private/confirmation route or the application root.');
}
for (const route of publicSeoRoutes.filter((item) => item.indexable)) {
  if (!sitemap.includes(`<loc>${route.canonical}</loc>`)) {
    throw new Error(`Sitemap is missing an indexable public route: ${route.canonical}`);
  }
}
const robots = await readFile(path.join(distDir, 'robots.txt'), 'utf8');
if (!robots.includes('Disallow: /') || !robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`)) {
  throw new Error('robots.txt must default-deny crawling and reference the canonical sitemap.');
}
for (const route of publicSeoRoutes.filter((item) => item.indexable)) {
  const pathname = new URL(route.canonical).pathname;
  if (!robots.includes(`Allow: ${pathname}import { readdir, readFile, stat } from 'node:fs/promises';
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

try {
  await stat(distDir);
} catch {
  throw new Error('Production output directory "dist" does not exist. Run the Vite build first.');
}

for (const relativePath of requiredPublicFiles) {
  try {
    await stat(path.join(distDir, relativePath));
  } catch {
    throw new Error(`Missing required production asset: dist/${relativePath}`);
  }
}


const legalConfig = await readFile(path.resolve('src/legal/legalConfig.ts'), 'utf8');
const siteUrl = legalConfig.match(/appUrl:\s*'([^']+)'/)?.[1]?.replace(/\/$/, '');
if (!siteUrl) throw new Error('Cannot verify public SEO routes without LEGAL.appUrl.');
const publicSeoRoutes = [
  { path: 'privacy-policy/index.html', canonical: `${siteUrl}/privacy-policy`, indexable: true },
  { path: 'terms/index.html', canonical: `${siteUrl}/terms`, indexable: true },
  { path: 'data-deletion/index.html', canonical: `${siteUrl}/data-deletion`, indexable: true },
  { path: 'data-deletion/confirmed/index.html', canonical: `${siteUrl}/data-deletion/confirmed`, indexable: false },
];
for (const route of publicSeoRoutes) {
  const html = await readFile(path.join(distDir, route.path), 'utf8');
  if (!html.includes(`<link rel="canonical" href="${route.canonical}" />`)) {
    throw new Error(`Missing or incorrect canonical URL in dist/${route.path}`);
  }
  if (route.indexable && !/name="robots" content="index, follow/.test(html)) {
    throw new Error(`Indexable public page is not explicitly indexable: dist/${route.path}`);
  }
  if (!route.indexable && !/name="robots" content="noindex, nofollow/.test(html)) {
    throw new Error(`Sensitive confirmation page must remain noindex: dist/${route.path}`);
  }
}
const privateIndex = await readFile(path.join(distDir, 'index.html'), 'utf8');
if (!/name="robots" content="noindex, nofollow/.test(privateIndex)) {
  throw new Error('The authenticated CRM SPA entry point must remain noindex.');
}
)) {
    throw new Error(`robots.txt does not explicitly allow the public route: ${pathname}`);
  }
}

const outputFiles = await walk(distDir);
const textFiles = outputFiles.filter((file) => /\.(?:html|css|js|mjs|json|webmanifest)$/i.test(file));
for (const file of textFiles) {
  const content = await readFile(file, 'utf8');
  if (content.includes('/src/assets/')) {
    throw new Error(`Stale source-tree asset URL found in production output: ${path.relative(distDir, file)}`);
  }
}

const emittedAssets = outputFiles.filter((file) => file.includes(`${path.sep}assets${path.sep}`));
if (emittedAssets.length === 0) {
  throw new Error('Vite did not emit any files into dist/assets.');
}

const hashedBundle = emittedAssets.some((file) => /\.[A-Z0-9_-]{6,}\.(?:js|css)$/i.test(path.basename(file)));
if (!hashedBundle) {
  throw new Error('No fingerprinted JavaScript or CSS bundle was found in dist/assets.');
}

console.log(`Production asset verification passed (${requiredPublicFiles.length} required public files, ${emittedAssets.length} emitted asset files).`);
