import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const distDir = path.resolve('dist');
const requiredPublicFiles = [
  'index.html',
  'favicon.ico',
  'favicon.svg',
  'apple-touch-icon.png',
  'manifest.webmanifest',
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

const outputFiles = await walk(distDir);
const textFiles = outputFiles.filter((file) => /\\.(?:html|css|js|mjs|json|webmanifest)$/i.test(file));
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

const hashedBundle = emittedAssets.some((file) => /\\.[A-Z0-9_-]{6,}\\.(?:js|css)$/i.test(path.basename(file)));
if (!hashedBundle) {
  throw new Error('No fingerprinted JavaScript or CSS bundle was found in dist/assets.');
}

console.log(`Production asset verification passed (${requiredPublicFiles.length} required public files, ${emittedAssets.length} emitted asset files).`);
