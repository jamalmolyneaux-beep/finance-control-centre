// Builds the "few files" version for uploading from a phone (no folders, no build step on GitHub).
// Note: the single-file build does not include PDF.js (vendor/); PDFs there open via Share / Save.
// Usage: npx esbuild@0.24.0 --version >/dev/null && node scripts/build-single.mjs <outdir>
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const out = process.argv[2] || 'dist-single';
mkdirSync(out, { recursive: true });
const r = await build({ entryPoints: ['src/app/main.js'], bundle: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none' });
let js = r.outputFiles[0].text;
if (/<\/script/i.test(js)) js = js.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/styles.css', 'utf8');
let html = readFileSync('index.html', 'utf8')
  .replace('<link rel="stylesheet" href="src/styles.css">', `<style>\n${css}\n</style>`)
  .replace('<script type="module" src="src/app/main.js"></script>', `<script>\n${js}\n</script>`)
  .replaceAll('icons/icon-192.png', 'icon-192.png');
writeFileSync(`${out}/index.html`, html);
writeFileSync(`${out}/manifest.webmanifest`, readFileSync('manifest.webmanifest', 'utf8').replaceAll('icons/', ''));
for (const s of ['192', '512']) copyFileSync(`icons/icon-${s}.png`, `${out}/icon-${s}.png`);
writeFileSync(`${out}/sw.js`, readFileSync('sw.js', 'utf8').replace(/const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'], null, 2)};`));
console.log('built', out, Math.round(html.length / 1024) + ' KB');
