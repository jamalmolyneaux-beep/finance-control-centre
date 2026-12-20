// Regenerates the offline file list in sw.js. Run after adding or removing files:  node scripts/build-sw.mjs
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
export const shellFiles = () => ['./', 'icons/icon-192.png', 'icons/icon-512.png', 'index.html', 'manifest.webmanifest', ...walk('src').sort(), 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js'];
if (import.meta.url === `file://${process.argv[1]}`) {
  const sw = readFileSync('sw.js', 'utf8').replace(/const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(shellFiles(), null, 2)};`);
  writeFileSync('sw.js', sw);
  console.log('sw.js updated');
}
