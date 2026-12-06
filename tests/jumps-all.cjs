const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  const res = {};
  for (const id of ['redstone','granite','ember','serpent']) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    res[id] = await p.evaluate(() => {
      const g = window.__game;
      g.rivals.update = () => {};
      g.game.begin(); g.game.countdownT = 0.001; g.step(0.2);
      let steer = 0, wasAir = false;
      const jumps = [];
      let maxAir = 0, maxGrade = 0, minGrade = 0;
      for (let i = 0; i < 3600; i++) {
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
        const want = d > 0.02 ? 1 : d < -0.02 ? -1 : 0;
        if (want !== steer) { g.key('KeyA', want === 1); g.key('KeyD', want === -1); steer = want; }
        g.key('KeyW', true);
        g.key('ShiftLeft', Math.abs(d) < 0.1 && sn.nitro > 0.4);
        g.step(0.05);
        const gr = g.track.slopeAt(sn.t) * 100;
        maxGrade = Math.max(maxGrade, gr); minGrade = Math.min(minGrade, gr);
        if (sn.airborne && !wasAir) jumps.push({ t: +sn.t.toFixed(2), lap: sn.lap, vy: +g.boat.vy.toFixed(1), kmh: Math.round(sn.speedKmh) });
        wasAir = sn.airborne;
        if (sn.airY > maxAir) maxAir = sn.airY;
      }
      return { jumps: jumps.length, maxAir: +maxAir.toFixed(2), maxGrade: Math.round(maxGrade), minGrade: Math.round(minGrade), byLap: [1,2,3].map(l => jumps.filter(j => j.lap === l).length), list: jumps.slice(0, 24), finalLap: g.game.lap, mode: g.game.mode };
    });
    console.log(id, JSON.stringify(res[id]));
  }
  await b.close();
})();
