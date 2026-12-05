const puppeteer = require('puppeteer-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=1440,900','--hide-scrollbars','--mute-audio'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 810, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.log('ERR', e.message));
  await page.goto(BASE + '?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(500);
  await page.evaluate(() => {
    const g = window.__game;
    g.game.begin();
    const r = g.rivals.racers[0];
    const c = g.camera;
    const h = r.heading;
    c.position.set(r.pos.x - Math.sin(h)*8 - Math.cos(h)*5, r.pos.y + 2.4, r.pos.z - Math.cos(h)*8 + Math.sin(h)*5);
    c.lookAt(r.pos.x, r.pos.y + 0.6, r.pos.z);
    c.fov = 45; c.updateProjectionMatrix();
    g.game.updateCamera = () => {};
    g.game.hud.hide();
  });
  await wait(400);
  await page.screenshot({ path: 'review/rv-close.png' });
  await browser.close();
})();
