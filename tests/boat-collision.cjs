// Drive the player into a rival head-on / from behind and assert the hulls
// never interpenetrate and both bodies separate.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 960, height: 540 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8123/index.html?q=low&track=ember', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });

  const out = await p.evaluate(() => {
    const g = window.__game;
    const R = g.rivals;
    g.game.begin();
    g.game.countdownT = 0.001;
    g.step(0.2);

    // Park the pack and place the player 9 m behind the pack leader, aimed at it.
    const target = R.racers[0];
    const t = g.track.project(target.pos, target.hint, 20).t;
    const startT = g.track.wrapT(t - 0.008);
    g.boat.reset(startT, 0);
    g.boat.heading = Math.atan2(target.pos.x - g.boat.pos.x, target.pos.z - g.boat.pos.z);
    g.boat.vel.copy(target.pos).sub(g.boat.pos).setY(0).normalize().multiplyScalar(30);
    g.boat.nitro = 1;
    g.boat.trackHint = Math.round(startT * g.track.samples);
    g.game.mode = 'running';

    const minGap = [];
    let overlaps = 0;
    let maxPen = 0;
    let closest = Infinity;
    for (let i = 0; i < 260; i++) {
      g.key('KeyW', true);
      g.step(1 / 60);
      const all = [...R.racers.map((r) => ({ x: r.pos.x, z: r.pos.z, h: r.heading, name: r.name })), { x: g.boat.pos.x, z: g.boat.pos.z, h: g.boat.heading, name: 'YOU' }];
      for (let a = 0; a < all.length; a++) {
        for (let b2 = a + 1; b2 < all.length; b2++) {
          const A = all[a], B = all[b2];
          const dist = Math.hypot(A.x - B.x, A.z - B.z);
          if (dist < closest) closest = dist;
          const hit = R.constructor.boxOverlap(A.x, A.z, A.h, B.x, B.z, B.h);
          if (hit) { overlaps++; maxPen = Math.max(maxPen, hit.depth); }
          if (A.name === 'YOU' || B.name === 'YOU') minGap.push(+dist.toFixed(2));
        }
      }
    }
    g.key('KeyW', false);
    minGap.sort((x, y) => x - y);
    return {
      overlaps,
      maxPen: +maxPen.toFixed(3),
      closest: +closest.toFixed(2),
      minPlayerGap: minGap[0],
      contactEvents: R.contact,
      playerKmh: +g.boat.speedKmh().toFixed(1),
    };
  });
  fs.writeFileSync('review/boat-collision.json', JSON.stringify({ out, errs }, null, 2));
  console.log(JSON.stringify({ out, errs }));
  await b.close();
})();
