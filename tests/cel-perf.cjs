// Fair A/B: same camera position (start line, chase), same quality, measure
// steady-state fps on the cel circuit vs a painted circuit. One browser, one
// page, sequential loads so the GPU is never shared between instances.
const puppeteer = require('puppeteer-core');
const os = require('os'), path = require('path'), fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const profile = path.join(os.tmpdir(), `perf-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
    args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio','--no-first-run',`--user-data-dir=${profile}`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const out = {};
  for (const track of ['redstone', 'inkwell']) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${track}`, { waitUntil: 'networkidle0', timeout: 120000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
    await wait(1500);
    // settle on the start line in chase view, running, standing still
    await p.evaluate(() => {
      const g = window.__game;
      g.game.hud.hideTitle(); g.game.begin(); g.game.countdownT = 0.001;
      g.game.mode = 'running'; g.game.timeLeft = 999;
      g.step(0.6); g.game.pause(); g.game.hud.showPause(false); g.game.hud.setCountdown(null);
    });
    await wait(1200);
    const r = await p.evaluate(async () => {
      const g = window.__game;
      const t0 = performance.now(); let n = 0;
      await new Promise((res) => { const tick = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
      const dt = (performance.now() - t0) / n;
      const i = g.renderer.info.render;
      return { fps: +(1000 / dt).toFixed(1), ms: +dt.toFixed(2), calls: i.calls, tris: i.triangles, cel: g.cel, dpr: g.renderer.getPixelRatio() };
    });
    out[track] = r;
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
  fs.rmSync(profile, { recursive: true, force: true });
})();
