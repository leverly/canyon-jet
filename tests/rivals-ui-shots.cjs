const puppeteer = require('puppeteer-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1440,900','--hide-scrollbars','--mute-audio'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message)));
  page.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) errors.push(m.text().slice(0,300)); });
  await page.goto(BASE + '?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(600);

  const drive = async (sec) => page.evaluate((sec) => {
    const g = window.__game;
    let steer = 0;
    const n = Math.round(sec / 0.05);
    for (let i = 0; i < n; i++) {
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
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false); g.key('ShiftLeft', false);
  }, sec);

  await page.evaluate(() => { window.__game.game.begin(); window.__game.game.countdownT = 2.4; });
  await wait(900);
  await page.screenshot({ path: 'review/rv-grid-hd.png' });

  await page.evaluate(() => { window.__game.game.countdownT = 0.01; });
  await wait(500);
  await drive(14);
  await page.screenshot({ path: 'review/rv-mid-hd.png' });

  await drive(95);
  await page.screenshot({ path: 'review/rv-late-hd.png' });

  // finish: drive until the race ends
  await drive(120);
  await wait(500);
  await page.screenshot({ path: 'review/rv-finish-hd.png' });
  console.log('mode', await page.evaluate(() => window.__game.snapshot().mode), 'rank', await page.evaluate(() => window.__game.snapshot().finalRank));
  console.log('errors', errors.slice(0, 8));
  await browser.close();
})();
