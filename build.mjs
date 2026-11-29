// Builds site/ into dist/, the folder that goes to Hostinger's public_html.
//   node build.mjs          build
//   node build.mjs --serve  build, then serve dist/ at http://localhost:8080 (no rebuild on save)
//   node build.mjs --zip    build, then pack dist/ into good-steward-compute-upload.zip (for a by-hand upload)
//
// What it does: bundles the two page scripts (js/main.js = the Journey, js/gridline.js = the Gridline page) with
// three.js into dist/js (one shared chunk), copies the styles, fonts and images, and writes the pages without the
// development import map. three.js comes from site/js/vendor (r169), the same file the pages use in development,
// so the only tool the build needs is esbuild.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const site = path.join(root, 'site'), dist = path.join(root, 'dist');
const args = new Set(process.argv.slice(2));

async function loadEsbuild() {
  try { return await import('esbuild'); }
  catch {                                          // a machine with esbuild installed globally (Claude's workspace)
    for (const p of ['/opt/npm-tools/node_modules/esbuild/lib/main.js']) if (fs.existsSync(p)) return import(pathToFileURL(p).href);
    throw new Error('esbuild is not installed: run  npm install  first.');
  }
}

// 'three' and 'three/addons/…' → the vendored copy
const vendorThree = {
  name: 'vendor-three',
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(site, 'js/vendor/three.module.js') }));
    b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: path.join(site, 'js/vendor/addons', a.path.slice('three/addons/'.length)) }));
  },
};

const copy = (from, to) => fs.cpSync(path.join(site, from), path.join(dist, to ?? from), { recursive: true });

const esbuild = await loadEsbuild();
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(site, 'js/main.js'), path.join(site, 'js/gridline.js')],
  bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2020',
  outdir: path.join(dist, 'js'), plugins: [vendorThree], logLevel: 'warning', legalComments: 'none',
});

for (const f of ['css', 'fonts', 'favicon.svg', '.htaccess', '404.html', 'robots.txt', 'sitemap.xml']) copy(f);
for (const f of fs.readdirSync(site)) if (/^og-.*\.(jpg|png)$/.test(f)) copy(f);
for (const page of ['index.html', 'journey.html']) {
  const html = fs.readFileSync(path.join(site, page), 'utf8').replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, '');
  fs.writeFileSync(path.join(dist, page), html);
}

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(dist);
const size = files.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`dist/: ${files.length} files, ${(size / 1024 / 1024).toFixed(2)} MB`);
for (const f of fs.readdirSync(path.join(dist, 'js'))) console.log(`  js/${f}  ${(fs.statSync(path.join(dist, 'js', f)).size / 1024).toFixed(0)} KB`);

if (args.has('--zip')) {
  const zip = path.join(root, 'good-steward-compute-upload.zip');
  fs.rmSync(zip, { force: true });
  execFileSync('zip', ['-qr', zip, '.'], { cwd: dist });
  console.log(`Packed ${path.basename(zip)}: upload it to public_html and extract it there.`);
}

if (args.has('--serve')) {
  const http = await import('node:http');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dist, p);
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(path.join(dist, '404.html'))); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
  }).listen(8080, () => console.log('Preview: http://localhost:8080  (Ctrl+C to stop)'));
}
