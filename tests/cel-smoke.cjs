// Interactive smoke on the cel circuit: pause, R reset, T restart, C camera
// cycle, weather buttons disabled, and a 3 s frame-rate reading.
const puppeteer = require('puppeteer-core');
const os = require('os'), path = require('path'), fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const profile = path.join(os.tmpdir(), `smoke-${process.pid}`);
  fs.rmSync(profile, { recursive: true, force: true });
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
    args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1280,760','--hide-scrollbars','--mute-audio','--no-first-run',`--user-data-dir=${profile}`] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=inkwell', { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(700);
  const out = {};

  out.weatherButtons = await p.evaluate(() => [...document.querySelectorAll('[data-w]')].map((x) => ({ w: x.dataset.w, disabled: x.disabled })));

  await p.keyboard.press('Enter');
  await wait(400);
  out.afterEnter = await p.evaluate(() => window.__game.snapshot().mode);

  await p.keyboard.press('KeyP');
  await wait(250);
  out.paused = await p.evaluate(() => ({ mode: window.__game.snapshot().mode, pauseOpen: !document.getElementById('pause').classList.contains('hidden') }));
  await p.keyboard.press('KeyP');
  await wait(250);
  out.resumed = await p.evaluate(() => window.__game.snapshot().mode);

  // drive a couple of seconds, then R, then T
  await p.evaluate(() => { const g = window.__game; g.key('KeyW', true); g.step(2.0); });
  const beforeR = await p.evaluate(() => window.__game.snapshot());
  await p.evaluate(() => { const g = window.__game; g.key('KeyW', false); g.recover('manual'); });
  const afterR = await p.evaluate(() => window.__game.snapshot());
  out.resetKeeps = { mode: afterR.mode, lap: afterR.lap, gates: afterR.gatesCleared, score: afterR.score, lateral: +afterR.lateral.toFixed(3) };

  await p.keyboard.press('KeyT');
  await wait(300);
  out.afterRestart = await p.evaluate(() => { const s = window.__game.snapshot(); return { mode: s.mode, lap: s.lap, score: s.score, gates: s.gatesCleared }; });

  const cams = [];
  for (let i = 0; i < 4; i++) {
    await p.keyboard.press('KeyC');
    await wait(200);
    cams.push(await p.evaluate(() => window.__game.game.camMode));
  }
  out.cameraCycle = cams;

  const perf = await p.evaluate(async () => {
    const t0 = performance.now(); let n = 0;
    await new Promise((res) => { const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    const dt = (performance.now() - t0) / n;
    const i = window.__game.renderer.info.render;
    return { fps: +(1000 / dt).toFixed(1), calls: i.calls, tris: i.triangles };
  });
  out.perf = perf;
  out.errs = errs;
  console.log(JSON.stringify(out, null, 1));
  await b.close();
  fs.rmSync(profile, { recursive: true, force: true });
})();
