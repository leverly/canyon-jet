// Captures the cel circuit at several points round the lap plus a perf reading.
// node tests/cel-capture.cjs [prefix]
const puppeteer = require('puppeteer-core');
const os = require('os');
const path = require('path');
const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PREFIX = process.argv[2] || '_cel-r5';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:8123/index.html';

// Deterministic autopilot: hold W, steer down the centreline 0.019 laps ahead.
const DRIVE_TO = `
  (targetT) => {
    const g = window.__game;
    const api = g.key;
    const norm = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    g.game.hud.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    let snap = g.snapshot(), sim = 0, steer = 0, boost = false;
    api('KeyW', true);
    while (sim < 150) {
      const t = g.snapshot().t;
      if (t >= targetT && g.snapshot().lap === 1) break;
      const aim = g.aimPoint(0.019);
      const desired = Math.atan2(aim.x - snap.pos.x, aim.z - snap.pos.z);
      const diff = norm(desired - snap.heading);
      const want = diff > 0.02 ? 1 : diff < -0.02 ? -1 : 0;
      if (want !== steer) {
        if (steer === 1) api('KeyA', false); if (steer === -1) api('KeyD', false);
        if (want === 1) api('KeyA', true); if (want === -1) api('KeyD', true);
        steer = want;
      }
      const wb = Math.abs(diff) < 0.1 && snap.nitro > 0.4;
      if (wb !== boost) { api('ShiftLeft', wb); boost = wb; }
      g.step(0.05); sim += 0.05; snap = g.snapshot();
    }
    return { t: +snap.t.toFixed(3), kmh: Math.round(snap.speedKmh), lap: snap.lap, air: snap.airborne, airY: +snap.airY.toFixed(2) };
  }
`;

(async () => {
  const profile = path.join(os.tmpdir(), `jetboat-cel-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const b = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist',
      '--window-size=1280,760', '--hide-scrollbars', '--mute-audio',
      '--no-first-run', `--user-data-dir=${profile}`],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text().slice(0, 200)); });
  await p.goto(`${BASE}?q=high&track=inkwell`, { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(1200);
  await p.screenshot({ path: `out/cmp/${PREFIX}-title.png` });

  const out = {};
  for (const [i, t] of [0.2, 0.34, 0.47, 0.66].entries()) {
    out['run' + (i + 1)] = await p.evaluate(new Function('return (' + DRIVE_TO + ')(' + t + ')'));
    await p.evaluate(() => { window.__game.game.hud.el.toast.classList.remove('show'); });
    await wait(700);
    await p.screenshot({ path: `out/cmp/${PREFIX}-run${i + 1}.png` });
  }

  const perf = await p.evaluate(async () => {
    const g = window.__game;
    const t0 = performance.now(); let n = 0;
    await new Promise((res) => { const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    const dt = (performance.now() - t0) / n;
    const i = g.renderer.info.render;
    return { frames: n, avgMs: +dt.toFixed(2), fps: +(1000 / dt).toFixed(1), calls: i.calls, tris: i.triangles, cel: g.cel };
  });
  await b.close();
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(JSON.stringify({ out, perf, errs }, null, 1));
})();
