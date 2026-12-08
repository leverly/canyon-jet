// First-person autopilot smoke: drive a whole lap section with the fp eye,
// checking the eye stays glued to the hull and inside the channel.
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text().slice(0, 200)); });
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const out = await p.evaluate(() => {
    const g = window.__game;
    const api = g.key;
    const norm = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    g.game.hud.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    g.game.countdownT = 0;
    g.game.mode = 'running';
    g.game.timeLeft = 999;
    g.game.setCamera(3);
    let steer = 0, sim = 0, maxD = 0, minD = 99, maxLat = 0, jumps = 0;
    api('KeyW', true);
    while (sim < 12) {
      const s = g.snapshot();
      const aim = g.aimPoint(0.019);
      const diff = norm(Math.atan2(aim.x - s.pos.x, aim.z - s.pos.z) - s.heading);
      const want = diff > 0.02 ? 1 : diff < -0.02 ? -1 : 0;
      if (want !== steer) {
        if (steer === 1) api('KeyA', false); if (steer === -1) api('KeyD', false);
        if (want === 1) api('KeyA', true); if (want === -1) api('KeyD', true);
        steer = want;
      }
      api('ShiftLeft', Math.abs(diff) < 0.1 && s.nitro > 0.4);
      g.step(0.05); sim += 0.05;
      const d = g.camera.position.distanceTo(g.boat.pos);
      maxD = Math.max(maxD, d); minD = Math.min(minD, d);
      const proj = g.track.project(g.camera.position, g.boat.trackHint, 20);
      maxLat = Math.max(maxLat, Math.abs(proj.lateral) - proj.halfWidth);
      if (g.boat.airborne) jumps++;
    }
    api('KeyW', false); api('KeyA', false); api('KeyD', false); api('ShiftLeft', false);
    const s = g.snapshot();
    return {
      cam: g.game.camModes[g.game.camMode].id,
      kmh: Math.round(s.speedKmh),
      t: +s.t.toFixed(3),
      eyeToHullMin: +minD.toFixed(2),
      eyeToHullMax: +maxD.toFixed(2),
      outsideLane: +maxLat.toFixed(2),
      airFrames: jumps,
    };
  });
  console.log(JSON.stringify({ out, errs }, null, 1));
  await b.close();
})();
