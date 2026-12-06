// Regression probe: vertical jitter of the hull on flat, level water.
// Reports mean/max |dy| per 1/120 s substep and counts "micro hops".
const puppeteer = require('puppeteer-core');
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
  const out = {};
  for (const track of ['redstone', 'granite', 'ember', 'serpent']) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${track}&w=day`, { waitUntil: 'networkidle0', timeout: 90000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    out[track] = await p.evaluate(() => {
      const g = window.__game;
      g.game.hud.hideTitle(); if (g.game.mode === 'title') g.game.begin();
      g.game.mode = 'running'; g.game.countdownT = 0; g.game.hud.setCountdown(null); g.game.timeLeft = 9999;
      const T0 = 0.055;
      g.boat.reset(T0, 0);
      const f = g.track.frameAt(T0);
      g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
      g.boat.vel.copy(f.tan).multiplyScalar(22);
      g.boat.nitro = 1;
      let prevY = null, sum = 0, n = 0, maxDy = 0, hops = 0, prevAir = false;
      for (let i = 0; i < 120 * 6; i++) {
        const aim = g.game.aimPoint(0.022);
        const diff = Math.atan2(aim.x - g.boat.pos.x, aim.z - g.boat.pos.z) - g.boat.heading;
        const d = Math.atan2(Math.sin(diff), Math.cos(diff));
        g.boat.input.steer = d > 0.03 ? 1 : d < -0.03 ? -1 : 0;
        g.boat.input.throttle = 1;
        const spd = Math.hypot(g.boat.vel.x, g.boat.vel.z);
        if (spd < 21) g.boat.vel.multiplyScalar(22 / Math.max(spd, 0.1));
        g.game.update(1 / 120, performance.now() / 1000 + i / 120);
        const y = g.boat.pos.y;
        if (prevY !== null) {
          const dy = Math.abs(y - prevY);
          // ignore real airborne frames: those are jumps, not bob
          if (!g.boat.airborne && !prevAir) { sum += dy; n++; maxDy = Math.max(maxDy, dy); }
          if (!prevAir && g.boat.airborne) hops++;
        }
        prevY = y; prevAir = g.boat.airborne;
      }
      return { meanAbsDy: +(sum / n).toFixed(5), maxDy: +maxDy.toFixed(4), airEvents: hops, collisions: g.snapshot().collisions, bankHits: g.snapshot().bankHits };
    });
  }
  console.log(JSON.stringify({ out, logs }, null, 1));
  await b.close();
})();
