// Drive straight at a ramp and capture the airborne moment.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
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
  p.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });

  // place the boat 30 m before the first ramp, aimed straight down the channel
  const setup = await p.evaluate(() => {
    const g = window.__game;
    g.game.photoMode = false;
    g.game.photoCam = false;
    g.game.hideTitle && g.game.hud.hideTitle();
    g.game.begin();
    const ramp = g.track.ramps()[0];
    const t = g.track.wrapT(ramp.t - 0.028);
    g.boat.reset(t, 0);
    g.boat.heading = Math.atan2(ramp.tan.x, ramp.tan.z);
    g.boat.vel.copy(ramp.tan).multiplyScalar(24);
    g.boat.nitro = 1;
    g.game.mode = 'running';
    g.game.countdownT = 0;
    g.game.timeLeft = 999;
    return { rampT: ramp.t, startT: t };
  });
  await wait(100);

  // hold throttle; sample height and airborne state at 60 Hz
  const trace = await p.evaluate(async () => {
    const g = window.__game;
    g.key('KeyW', true);
    const out = [];
    for (let i = 0; i < 420; i++) {
      const before = { pos: [g.boat.pos.x, g.boat.pos.z] };
      g.step(1 / 60);
      const b = g.boat;
      const info = g.game.boat;
      const proj = b.track.project(b.pos, b.trackHint, 10);
      const moved = Math.hypot(b.pos.x - before.pos[0], b.pos.z - before.pos[1]);
      out.push({ t: +proj.t.toFixed(4), x: +b.pos.x.toFixed(1), z: +b.pos.z.toFixed(1), lat: +proj.lateral.toFixed(1), hw: +proj.halfWidth.toFixed(1), y: +b.pos.y.toFixed(2), air: b.airborne, airY: +b.airY.toFixed(2), vy: +b.airVy.toFixed(2), kmh: +b.speedKmh().toFixed(1), moved: +moved.toFixed(3), ev: b.events.map(e=>e.type).join('|') });
      if (b.airborne && b.airY > 0.4) break;
    }
    return out;
  });
  await wait(120);
  await p.screenshot({ path: 'review/ramp-launch.png' });
  const shot = await p.evaluate(() => {
    const g = window.__game;
    const b = g.boat;
    return { air: b.airborne, airY: b.airY, y: b.pos.y, mode: g.game.mode };
  });
  await wait(120);
  await p.screenshot({ path: 'review/ramp-air.png' });

  fs.writeFileSync('review/ramp-trace.json', JSON.stringify({ setup, shot, tail: trace.slice(-24), logs }, null, 2));
  console.log(JSON.stringify({ setup, shot, tail: trace.slice(-8), logs }));
  await b.close();
})();
