// Launch off a specific ramp with light steering to hold the deck's lane.
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?q=low&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const out = await p.evaluate(() => {
    const g = window.__game;
    g.rivals.update = () => {};
    g.game.begin(); g.game.countdownT = 0.001; g.step(0.2);
    const ramp = g.track.ramps()[0];
    const t0 = g.track.wrapT(ramp.t - 0.020);
    g.boat.reset(t0, ramp.lateral);
    const f = g.track.frameAt(t0);
    g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
    g.boat.vel.copy(f.tan).multiplyScalar(24);
    g.boat.nitro = 1;
    g.game.mode = 'running'; g.game.timeLeft = 999;
    let onDeck = false, launched = false, maxAir = 0, minLat = 99, maxLat = -99;
    for (let i = 0; i < 240; i++) {
      // steer to hold the ramp's lateral line
      const sn = g.snapshot();
      const aim = g.aimPoint(0.012);
      const f2 = g.track.frameAt(g.track.wrapT(sn.t + 0.012));
      const target = f2.p.clone().addScaledVector(f2.right, ramp.lateral);
      const want = Math.atan2(target.x - sn.pos.x, target.z - sn.pos.z);
      let d = ((want - sn.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      g.key('KeyA', d > 0.03); g.key('KeyD', d < -0.03);
      g.key('KeyW', true);
      g.step(1 / 60);
      if (g.boat.onRamp) onDeck = true;
      if (g.boat.airborne) { launched = true; maxAir = Math.max(maxAir, g.boat.airY); }
      minLat = Math.min(minLat, sn.lateral); maxLat = Math.max(maxLat, sn.lateral);
      if (launched && !g.boat.airborne) break;
    }
    g.key('KeyW', false);
    return { rampT: ramp.t, onDeck, launched, maxAir: +maxAir.toFixed(2), lat: [ +minLat.toFixed(1), +maxLat.toFixed(1) ], jumps: g.game.jumps || 0 };
  });
  console.log(JSON.stringify(out));
  await b.close();
})();
