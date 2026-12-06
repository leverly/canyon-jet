const puppeteer = require('puppeteer-core');
const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=960,580', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 960, height: 540 });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8123/index.html?q=low&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const out = await p.evaluate(() => {
    const g = window.__game;
    g.game.begin();
    g.game.countdownT = 0.001;
    g.step(0.2);
    let steer = 0;
    const log = [];
    let maxAir = 0, jumpsSeen = 0, wasAir = false;
    for (let i = 0; i < 2400; i++) {
      const sn = g.snapshot();
      if (sn.mode !== 'running') break;
      const aim = g.aimPoint(0.019);
      const diff = Math.atan2(aim.x - sn.pos.x, aim.z - sn.pos.z) - sn.heading;
      let d = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const off = sn.lateral / sn.halfWidth;
      if (Math.abs(off) > 0.45) {
        const c = g.track.pointAt(g.track.wrapT(sn.t + 0.01));
        const cd = Math.atan2(c.x - sn.pos.x, c.z - sn.pos.z) - sn.heading;
        const cdn = ((cd + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        d = d * 0.55 + cdn * 0.45;
      }
      let want = 0;
      if (d > 0.02) want = 1; else if (d < -0.02) want = -1;
      if (want !== steer) { g.key('KeyA', want === 1); g.key('KeyD', want === -1); steer = want; }
      g.key('KeyW', true);
      g.key('ShiftLeft', Math.abs(d) < 0.1 && sn.nitro > 0.4);
      g.step(0.05);
      if (sn.airborne && !wasAir) { jumpsSeen++; log.push({ i, t: +sn.t.toFixed(3), airY: sn.airY, kmh: +sn.speedKmh.toFixed(1) }); }
      wasAir = sn.airborne;
      if (sn.airY > maxAir) maxAir = sn.airY;
    }
    return { jumpsSeen, maxAir: +maxAir.toFixed(2), log, finalT: +g.snapshot().t.toFixed(3), laps: g.snapshot().lap };
  });
  fs.writeFileSync('review/autopilot-jumps.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
  await b.close();
})();
