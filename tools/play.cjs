// node tools/play.cjs steps.js out-prefix [w] [h] [query] : boots the real game, then runs the steps with {page, shot, sleep}.
const { serve, launch } = require('./shoot.cjs'), path = require('path');
(async () => {
  const [, , file, out, w = 960, h = 540, q = 'q=low&debug'] = process.argv, s = await serve(), b = await launch(), page = await b.newPage({ viewport: { width: +w, height: +h } }); let n = 0; const seen = new Set();
  page.on('console', (m) => { const t = m.text(); if (['error', 'warning'].includes(m.type()) && !/GPU stall|fonts\.g|ERR_|AudioContext/.test(t) && !seen.has(t.slice(0, 80)) && n++ < 14) { seen.add(t.slice(0, 80)); console.log('[' + m.type() + ']', t.slice(0, 1500)); } }); page.on('pageerror', (e) => console.log('[pageerror]', e.message, (e.stack || '').slice(0, 700)));
  const t = Date.now(); await page.goto(`http://localhost:${s.address().port}/index.html?${q}`); try { await page.waitForFunction(() => window.GAME && window.GAME.ready || !document.getElementById('booterr').hidden, null, { timeout: 150000 }); } catch { console.log('boot timeout', await page.evaluate(() => document.getElementById('bootmsg').textContent)); }
  console.log('boot', ((Date.now() - t) / 1000).toFixed(1) + 's', await page.evaluate(() => document.getElementById('booterr').textContent)); const shot = (name) => page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 84, timeout: 60000 }); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try { await require(path.resolve(file))({ page, shot, sleep, log: (...a) => console.log(...a) }); } catch (e) { console.log('STEP FAILED', e.message.slice(0, 900)); } await b.close(); s.close(); process.exit(0);
})();
