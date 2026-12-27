// node tools/shoot.cjs page.html out-prefix '[{name,...opts}]' [w] [h]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
exports.serve = () => new Promise((res) => { const s = http.createServer((q, a) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { a.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); a.end(d); }); }).listen(0, () => res(s)); });
exports.launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (require.main === module) (async () => {
  const [, , page, out, list, w = 1280, h = 720] = process.argv, s = await exports.serve(), b = await exports.launch(), p = await b.newPage({ viewport: { width: +w, height: +h } }); let errs = 0, fail = 0;
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && errs++ < 12 && !/GPU stall/.test(m.text())) console.log('[' + m.type() + ']', m.text().slice(0, 1800)); }); p.on('pageerror', (e) => { fail = 1; console.log('[pageerror]', e.message, (e.stack || '').slice(0, 600)); });
  await p.goto(`http://localhost:${s.address().port}/${page}`); const t = Date.now(); for (;;) { if (await p.evaluate('!!window.ready')) break; if (fail || Date.now() - t > 200000) { console.log('gave up'); process.exit(1); } await p.waitForTimeout(400); } console.log('ready', Date.now() - t, 'ms');
  for (const o of JSON.parse(list)) { const r = await p.evaluate((o) => window.shot(o), o); console.log(o.name, JSON.stringify(r)); await p.screenshot({ path: `${out}${o.name}.jpg`, type: 'jpeg', quality: 86 }); }
  await b.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
