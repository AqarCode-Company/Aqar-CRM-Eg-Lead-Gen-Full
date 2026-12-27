import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist']);

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (entry.isFile() && /\.(md|mdx)$/i.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

export function checkDocs(root = ROOT) {
  const mdFiles = walk(root);
  const errors = [];
  if (mdFiles.length === 0) {
    errors.push('documentation scope matched no Markdown files');
    return { mdFiles, errors };
  }

  const linkRegex = /\[[^\]]*\]\(([^)]+)\)/g;

  for (const file of mdFiles) {
    // Report POSIX-style paths on every platform, so the message is the same in tests and CI.
    const rel = path.relative(root, file).split(path.sep).join('/');
    const content = fs.readFileSync(file, 'utf8');
    if (!content.trim()) {
      errors.push(`${rel}: empty markdown file`);
      continue;
    }

    const stripped = content
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`]*`/g, '');

    let match;
    while ((match = linkRegex.exec(stripped)) !== null) {
      const rawTarget = match[1].trim();
      if (
        !rawTarget ||
        rawTarget.startsWith('http://') ||
        rawTarget.startsWith('https://') ||
        rawTarget.startsWith('mailto:') ||
        rawTarget.startsWith('#')
      ) {
        continue;
      }
      const [targetPath] = rawTarget.split('#');
      if (!targetPath) continue;
      const resolved = path.resolve(path.dirname(file), targetPath);
      if (!fs.existsSync(resolved)) {
        errors.push(`${rel}: broken link -> ${rawTarget}`);
      }
    }
  }

  // A document the index does not list is one nobody finds, and one nobody deletes when it is done.
  const index = path.join(root, 'docs', 'README.md');
  if (fs.existsSync(index)) {
    const listed = new Set(
      [...fs.readFileSync(index, 'utf8').matchAll(linkRegex)].map((link) =>
        path.resolve(path.dirname(index), link[1].trim().split('#')[0]),
      ),
    );
    for (const file of mdFiles) {
      if (file.startsWith(path.join(root, 'docs') + path.sep) && file !== index && !listed.has(path.resolve(file))) {
        errors.push(`${path.relative(root, file).split(path.sep).join('/')}: not listed in docs/README.md`);
      }
    }
  }

  return { mdFiles, errors };
}

function main() {
  const { mdFiles, errors } = checkDocs();
  if (errors.length > 0) {
    console.error(`Documentation check failed (${errors.length} issue(s)):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`docs: clean (${mdFiles.length} markdown files checked)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
