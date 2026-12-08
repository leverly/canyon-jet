// Camera cycle smoke: C must walk chase -> wide -> helm -> fp -> chase,
// and the fp eye must stay attached to the hull while driving.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()); });
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  await p.evaluate(() => {
    const g = window.__game;
    g.game.begin();
    g.game.mode = 'running';
    g.game.countdownT = 0;
    g.game.hud.setCountdown(null);
    g.game.timeLeft = 999;
  });
  const seq = await p.evaluate(() => {
    const g = window.__game.game;
    const out = [g.camModes[g.camMode].id];
    for (let i = 0; i < 4; i++) { g.cycleCamera(); out.push(g.camModes[g.camMode].id); }
    g.setCamera(3);
    return out;
  });
  // drive a few seconds in fp: the eye must ride the hull, not drift away
  const probe = await p.evaluate(() => {
    const g = window.__game;
    const errs = [];
    for (let i = 0; i < 240; i++) {
      g.boat.input.throttle = 1;
      g.step(1 / 120);
      const d = g.camera.position.distanceTo(g.boat.pos);
      if (d > 3.2 || d < 0.2) errs.push(+d.toFixed(2));
    }
    const proj = g.track.project(g.camera.position, g.boat.trackHint, 20);
    return {
      cam: g.game.camModes[g.game.camMode].id,
      kmh: Math.round(g.boat.speedKmh()),
      camToHull: +g.camera.position.distanceTo(g.boat.pos).toFixed(2),
      lateral: +proj.lateral.toFixed(2),
      halfWidth: +proj.halfWidth.toFixed(2),
      driftErrs: errs.slice(0, 8),
    };
  });
  await wait(900);
  await p.screenshot({ path: 'review/cam-fp-driving.png' });
  console.log(JSON.stringify({ seq, probe, logs }, null, 1));
  await b.close();
})();
