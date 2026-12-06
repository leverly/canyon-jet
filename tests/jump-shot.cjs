// Capture the airborne moment at a crest / ramp.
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
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=serpent', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const st = await p.evaluate(() => {
    const g = window.__game;
    g.game.begin();
    g.game.countdownT = 0.001;
    g.step(0.2);
    const ramp = g.track.ramps().find((r) => r.t > 0.4) || g.track.ramps()[0];
    const t0 = g.track.wrapT(ramp.t - 0.030);
    g.boat.reset(t0, 0);
    const f = g.track.frameAt(t0);
    g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
    g.boat.vel.copy(f.tan).multiplyScalar(26);
    g.boat.nitro = 1;
    g.game.mode = 'running';
    g.game.timeLeft = 999;
    g.game.hud.setCountdown(null);
    for (let i = 0; i < 400; i++) {
      g.key('KeyW', true);
      g.step(1 / 60);
      if (g.boat.airborne && g.boat.airY > 1.0) break;
    }
    g.key('KeyW', false);
    g.game.pause();
    g.game.hud.showPause(false);
    return { air: g.boat.airborne, airY: +g.boat.airY.toFixed(2), vy: +g.boat.vy.toFixed(2), kmh: +g.boat.speedKmh().toFixed(0) };
  });
  await wait(1400);
  await p.screenshot({ path: 'review/jump-air.png' });
  console.log(JSON.stringify(st));
  await b.close();
})();
