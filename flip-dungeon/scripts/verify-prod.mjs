import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const forbidden = [
  '?seed',
  '?floor',
  '?unlockAll',
  'readDevOptions',
  'createDevRun',
  'devPlayerFromFloor',
];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(path)));
    else files.push(path);
  }
  return files;
}

const files = await walk(dist);
const hits = [];
for (const file of files) {
  if (!/\.(js|css|html|json|webmanifest)$/.test(file)) continue;
  const text = await readFile(file, 'utf8');
  for (const needle of forbidden) {
    if (text.includes(needle)) hits.push(`${file}: ${needle}`);
  }
}

if (hits.length > 0) {
  console.error('Production build contains dev-only strings:');
  for (const hit of hits) console.error(`- ${hit}`);
  process.exit(1);
}

console.log(`Production build clean: no dev-only strings in ${files.length} files.`);
