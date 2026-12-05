const puppeteer = require('puppeteer-core');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const logs = [];
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') logs.push(`[error] ${m.text()}`); });
  await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 30000 });
  await page.click('#start-btn');
  await new Promise((r) => setTimeout(r, 3400));
  await page.keyboard.down('KeyW');
  await new Promise((r) => setTimeout(r, 2500));
  const snap = await page.evaluate(() => window.__game.snapshot());
  await page.screenshot({ path: 'review/play-01.png' });
  await new Promise((r) => setTimeout(r, 2500));
  await page.screenshot({ path: 'review/play-02.png' });
  await page.keyboard.up('KeyW');
  console.log(JSON.stringify({ snap, logs }, null, 2));
  await browser.close();
})();
