// Verify the inventory and Git blob identity of the vendored design skills.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const manifest = JSON.parse(readFileSync('docs/agents/design-vendor-provenance.json', 'utf8'));
const roots = ['.agents/skills/impeccable', '.agents/skills/ui-ux-pro-max'];
const entries = new Map(manifest.files.map((file) => [file.path, file]));
const errors = [];
if (entries.size !== manifest.files.length) errors.push('Duplicate manifest paths');

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__pycache__' || entry.name.endsWith('.pyc')) continue;
    const path = join(dir, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) walk(path);
    else if (!entries.has(path)) errors.push(`Missing provenance: ${path}`);
  }
}
for (const root of roots) walk(root);
for (const file of manifest.files) {
  let data;
  try { data = readFileSync(file.path); } catch { errors.push(`Missing file: ${file.path}`); continue; }
  if (file.disposition === 'local') continue;
  if (!manifest.sources[file.source] || !file.upstreamPath || !/^[a-f0-9]{40}$/.test(file.upstreamBlob ?? '')) {
    errors.push(`Incomplete upstream reference: ${file.path}`);
    continue;
  }
  if (file.disposition === 'identical') {
    const blob = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    if (blob !== file.upstreamBlob) errors.push(`Upstream blob changed: ${file.path}`);
  } else if (file.disposition !== 'adapted') errors.push(`Unknown disposition: ${file.path}`);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`Verified ${entries.size} design vendor files.`);
