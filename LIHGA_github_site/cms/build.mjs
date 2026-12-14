// Usage: node cms/build.mjs <siteDir>   (run by the deploy workflow on the merged _site folder)
import fs from 'fs';
import path from 'path';
import { transform } from './apply.mjs';

const root = path.resolve(process.argv[2] || '.');
const base = JSON.parse(fs.readFileSync(path.join(root, 'cms/base.json'), 'utf8'));
const content = JSON.parse(fs.readFileSync(path.join(root, 'cms/content.json'), 'utf8'));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['admin', 'cms', 'images', '.git'].includes(e.name)) walk(p, out); }
    else if (e.name === 'index.html') out.push(p);
  }
  return out;
}
let n = 0;
for (const f of walk(root)) {
  const rel = path.relative(root, f);
  const html = fs.readFileSync(f, 'utf8');
  const out = transform(html, base, content, rel.startsWith('ja/') ? 'ja' : 'en');
  if (out !== html) { fs.writeFileSync(f, out); n++; }
}
console.log(`cms: updated ${n} page(s)`);
