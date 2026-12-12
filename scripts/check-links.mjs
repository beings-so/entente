#!/usr/bin/env node
// Checks every relative link in the repository's Markdown files: the file it
// points to must exist and, for a link to a heading (`file.md#anchor`), the
// heading must exist too. External links (http, mailto) are not checked.
//
//   node scripts/check-links.mjs        exits 1 and lists broken links

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const SKIP = new Set(['node_modules', 'dist', '.git', '.claude', '.venv', '.data']);

function markdownFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...markdownFiles(full));
    else if (name.endsWith('.md')) out.push(full);
  }
  return out;
}

/** The text outside fenced code blocks and inline code. */
function prose(text) {
  return text.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
}

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens, repeats numbered. */
function anchors(file) {
  const seen = new Map();
  const out = new Set();
  for (const line of prose(readFileSync(file, 'utf8')).split('\n')) {
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = m[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replace(/ /g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  // Explicit anchors: <a id="..."></a>
  for (const m of readFileSync(file, 'utf8').matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) out.add(m[1]);
  return out;
}

const cache = new Map();
const anchorsOf = (file) => {
  if (!cache.has(file)) cache.set(file, anchors(file));
  return cache.get(file);
};

const broken = [];
for (const file of markdownFiles(root)) {
  const text = prose(readFileSync(file, 'utf8'));
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const [rawPath, hash] = target.split('#');
    const resolved = rawPath ? path.resolve(path.dirname(file), decodeURIComponent(rawPath)) : file;
    const where = path.relative(root, file);
    if (!existsSync(resolved)) {
      broken.push(`${where}: ${target} (no such file)`);
      continue;
    }
    if (hash && resolved.endsWith('.md') && !anchorsOf(resolved).has(hash.toLowerCase())) {
      broken.push(`${where}: ${target} (no such heading)`);
    }
  }
}

if (broken.length) {
  console.error(`${broken.length} broken ${broken.length === 1 ? 'link' : 'links'}:`);
  for (const b of broken) console.error(`  ${b}`);
  process.exit(1);
}
console.log('All Markdown links resolve.');
