const puppeteer = require('puppeteer-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1280,760','--hide-scrollbars','--mute-audio'] });
  const out = {};
  for (const w of ['night', 'rain']) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message)));
    page.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) errors.push(m.text().slice(0,200)); });
    await page.goto(`${BASE}?q=low&track=serpent&w=${w}`, { waitUntil: 'networkidle0', timeout: 120000 });
    await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
    await wait(400);
    await page.evaluate(() => {
      const g = window.__game;
      g.game.begin();
      g.game.countdownT = 0.01;
      g.step(0.3);
      let steer = 0;
      for (let i = 0; i < 500; i++) {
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
    await wait(600);
    await page.screenshot({ path: `review/rv-${w}.png` });
    out[w] = { errors: errors.slice(0, 5), snap: await page.evaluate(() => {
      const s = window.__game.snapshot();
      return { mode: s.mode, rank: s.rank, lap: s.lap, boats: s.boats.length };
    }) };
    await page.close();
  }
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
