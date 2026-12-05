const puppeteer = require('puppeteer-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
    args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader','--use-gl=angle','--window-size=960,600','--hide-scrollbars','--mute-audio'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.log('ERR', e.message));
  await page.goto(BASE + '?q=low&track=ember', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(400);
  await page.evaluate(() => { const g = window.__game; g.game.begin(); g.game.countdownT = 0.01; });
  await wait(500);
  await page.evaluate(() => { const g = window.__game; g.step(25); });
  await wait(200);
  await page.screenshot({ path: 'review/rv-960.png' });
  const overlap = await page.evaluate(() => {
    const a = document.getElementById('minimap-panel').getBoundingClientRect();
    const b = document.querySelector('.speed-panel').getBoundingClientRect();
    return { map: [a.left, a.top, a.right, a.bottom], speed: [b.left, b.top, b.right, b.bottom], overlap: !(a.bottom < b.top || a.top > b.bottom || a.right < b.left || a.left > b.right) };
  });
  console.log(JSON.stringify(overlap));
  await browser.close();
})();
