// Packs the gift build (dist-gift/) into ONE html file that opens by double-click,
// on Windows or Mac, with no server: the JS and CSS are put inside the page.
// Usage: npm run build:share  ->  share/BatuSeremban.html (+ share/BatuSeremban.zip)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const dist = 'dist-gift';
let html = readFileSync(join(dist, 'index.html'), 'utf8');

const js = html.match(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/);
const css = html.match(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/);
if (!js || !css) throw new Error('dist-gift/index.html: script or stylesheet tag not found');

const code = readFileSync(join(dist, js[1]), 'utf8');
if (/<\/script/i.test(code)) throw new Error('the game code contains "</script": cannot inline it');
const style = readFileSync(join(dist, css[1]), 'utf8');

// functions as replacers, so "$&" etc. in the code are not treated as patterns
html = html
  .replace(/\s*<meta name="claude:search"[^>]*>/, '')
  .replace(css[0], () => `<style>\n${style}\n</style>`)
  .replace(js[0], () => `<script type="module">\n${code}\n</script>`);

mkdirSync('share', { recursive: true });
writeFileSync('share/BatuSeremban.html', html);
execFileSync('zip', ['-j', '-q', '-X', 'share/BatuSeremban.zip', 'share/BatuSeremban.html']);
console.log(`share/BatuSeremban.html (${(html.length / 1024).toFixed(0)} KB) and share/BatuSeremban.zip`);
