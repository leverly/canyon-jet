const puppeteer = require('puppeteer-core');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle',
      '--window-size=1440,900', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });

  await page.goto(`${BASE}?q=high&track=redstone`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(700);
  await page.screenshot({ path: 'review/rv-title.png' });

  await page.click('#start-btn');
  await page.evaluate(() => { window.__game.game.countdownT = 0.001; });
  await wait(900);
  await page.screenshot({ path: 'review/rv-start.png' });

  // close-up of a rival: put the camera alongside the pack
  await page.evaluate(() => {
    const g = window.__game;
    g.step(4.0);
    const r = g.rivals.racers[0];
    const boat = g.boat;
    boat.pos.copy(r.pos).addScaledVector(new window.__game.scene.constructor ? {x:0,y:0,z:0} : {x:0,y:0,z:0}, 0);
  });
  await wait(400);

  // drive 12 s of sim so the field spreads a little, then shoot the chase + map
  await page.evaluate(() => {
    const g = window.__game;
    let steer = 0;
    for (let i = 0; i < 300; i++) {
      const sn = g.snapshot();
      if (sn.mode !== 'running') break;
      const aim = g.aimPoint(0.019);
      const diff = Math.atan2(aim.x - sn.pos.x, aim.z - sn.pos.z) - sn.heading;
      let d = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const want = d > 0.02 ? 1 : d < -0.02 ? -1 : 0;
      if (want !== steer) { g.key('KeyA', want === 1); g.key('KeyD', want === -1); steer = want; }
      g.key('KeyW', true);
      g.step(0.05);
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false);
  });
  await wait(500);
  await page.screenshot({ path: 'review/rv-chase.png' });

  // orbit the camera around a rival for a beauty shot
  await page.evaluate(() => {
    const g = window.__game;
    const r = g.rivals.racers[1];
    const c = g.camera;
    const f = g.track.frameAt(g.snapshot().t + 0.004);
    c.position.set(f.p.x - f.right.x * 7 - f.tan.x * 13, f.p.y + 4.2, f.p.z - f.right.z * 7 - f.tan.z * 13);
    c.lookAt(r.root.position.x, r.root.position.y + 0.8, r.root.position.z);
    c.fov = 42;
    c.updateProjectionMatrix();
    g.game.updateCamera = () => {};
  });
  await wait(500);
  await page.screenshot({ path: 'review/rv-rival-beauty.png' });
  console.log('errors', errors.slice(0, 10));
  await browser.close();
})();
