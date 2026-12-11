// Repeat the r13 drive frame to measure run-to-run variance in the painted
// build (same page code, two loads). If the two reps differ as much as r12 vs
// r13, the delta is autopilot/camera variance, not an art regression.
const puppeteer = require('puppeteer-core');
const os = require('os'), path = require('path'), fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DRIVE_TO = `
  (targetT) => {
    const g = window.__game; const api = g.key;
    const norm = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    g.game.hud.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    const snap0 = g.snapshot();
    let snap = snap0, sim = 0, steer = 0, boost = false, laps0 = snap0.lap;
    api('KeyW', true);
    while (sim < 120) {
      const t = g.snapshot().t;
      if (t >= targetT && g.snapshot().lap === laps0) break;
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
    api('KeyW', false); api('KeyA', false); api('KeyD', false); api('ShiftLeft', false);
    return { t: snap.t, kmh: snap.speedKmh };
  }
`;
(async () => {
  const profile = path.join(os.tmpdir(), `rep-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
    args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio','--no-first-run',`--user-data-dir=${profile}`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const out = [];
  for (const rep of [1, 2]) {
    await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 120000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
    await wait(800);
    const r = await p.evaluate(new Function('return (' + DRIVE_TO + ')(0.62)'));
    await p.evaluate(() => window.__game.game.hud.el.toast.classList.remove('show'));
    await wait(500);
    await p.screenshot({ path: `out/cmp/_r13-rep${rep}-drive.png` });
    out.push(r);
  }
  console.log(JSON.stringify(out));
  await b.close();
  fs.rmSync(profile, { recursive: true, force: true });
})();
