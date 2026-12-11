// Verifies the gh-pages mirror served under the project subpath: boots, loads
// the cel circuit, and reports page errors plus any non-2xx/3xx responses.
const puppeteer = require('puppeteer-core');
const os = require('os'), path = require('path'), fs = require('fs');
const BASE = process.argv[2] || 'http://127.0.0.1:8199/canyon-jet/index.html';
const TAG = process.argv[3] || 'local';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const profile = path.join(os.tmpdir(), `dep-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
    args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio','--no-first-run',`--user-data-dir=${profile}`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [], bad = [];
  p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error' && !/AudioContext/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  p.on('response', (r) => { const s = r.status(); if (s >= 400) bad.push(`${s} ${r.url()}`); });

  const out = { base: BASE, tag: TAG };
  // painted circuit first: the reference-matched path must still boot
  await p.goto(`${BASE}?q=high&track=redstone`, { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  out.redstone = await p.evaluate(() => ({
    id: window.__game.track.id, cel: window.__game.cel,
    passes: window.__game.composer.passes.map((x) => x.constructor.name),
    hasDepth: !!window.__game.composer.renderTarget1.depthTexture,
    cards: document.querySelectorAll('.track-card').length,
  }));
  // cel circuit
  await p.goto(`${BASE}?q=high&track=inkwell`, { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(800);
  out.inkwell = await p.evaluate(() => ({
    id: window.__game.track.id, cel: window.__game.cel, celPass: !!window.__game.celPass,
    passes: window.__game.composer.passes.map((x) => x.constructor.name),
    hasDepth: !!window.__game.composer.renderTarget1.depthTexture,
    inkSrc: !!document.querySelector('script[src*="main.js"]'),
  }));
  await p.screenshot({ path: `review/deploy-${TAG}-inkwell.png` });
  out.celPassSource = await p.evaluate(async () => {
    const r = await fetch('./src/cel.js?cb=' + Date.now());
    const t = await r.text();
    return { status: r.status, hasInkGate: t.includes('persist'), hasCelPass: t.includes('class CelPass'), bytes: t.length };
  });
  out.errors = errs;
  out.httpErrors = bad;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
  fs.rmSync(profile, { recursive: true, force: true });
})();
