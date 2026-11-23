import { access, readdir, readFile } from 'node:fs/promises';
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
const requiredPwaFiles = [
  'sw.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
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

for (const file of requiredPwaFiles) {
  try {
    await access(join(dist, file));
  } catch {
    console.error(`Missing PWA file: ${file}`);
    process.exit(1);
  }
}

const indexHtml = await readFile(join(dist, 'index.html'), 'utf8');
const manifestLink = indexHtml.match(/<link[^>]+rel="manifest"[^>]*>/i)?.[0] ?? '';
if (!manifestLink.includes('crossorigin="use-credentials"')) {
  console.error(
    'Manifest link is missing crossorigin="use-credentials"; Cloudflare Access would block it.',
  );
  process.exit(1);
}

const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'));
if (manifest.name !== 'Flip Dungeon' || manifest.display !== 'standalone') {
  console.error('Manifest name/display does not match the PWA contract.');
  process.exit(1);
}
if (manifest.orientation !== 'portrait') {
  console.error('Manifest orientation must be portrait.');
  process.exit(1);
}
if (!Array.isArray(manifest.icons) || manifest.icons.length < 3) {
  console.error('Manifest must list 192, 512 and maskable icons.');
  process.exit(1);
}

const serviceWorker = await readFile(join(dist, 'sw.js'), 'utf8');
if (!serviceWorker.includes('precacheAndRoute') || !serviceWorker.includes('SKIP_WAITING')) {
  console.error('Service worker is missing precache or prompt-mode skip-waiting support.');
  process.exit(1);
}

console.log(
  `Production build clean: no dev-only strings in ${files.length} files; manifest uses credentials; SW and icons present.`,
);
