// 배포용 폴더 dist/ 를 만든다: npm run build
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const ENTRIES = ['index.html', 'style.css', 'manifest.webmanifest', 'CREDITS.md', 'src', 'assets', 'icons'];

function walk(rel) {
  const abs = path.join(root, rel);
  if (fs.statSync(abs).isFile()) return [rel];
  return fs.readdirSync(abs).sort().flatMap((name) => walk(`${rel}/${name}`));
}

const files = ENTRIES.flatMap(walk);
const hash = crypto.createHash('sha1');
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(root, f)));
const template = fs.readFileSync(path.join(root, 'tools/sw.template.js'), 'utf8');
hash.update(template);
const version = hash.digest('hex').slice(0, 10);

const sw = template
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)], null, 2));
fs.writeFileSync(path.join(root, 'sw.js'), sw);

fs.rmSync(dist, { recursive: true, force: true });
for (const f of [...files, 'sw.js']) {
  fs.mkdirSync(path.dirname(path.join(dist, f)), { recursive: true });
  fs.copyFileSync(path.join(root, f), path.join(dist, f));
}
console.log(`dist: ${files.length + 1} files, version ${version}`);
