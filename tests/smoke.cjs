const puppeteer = require('puppeteer-core');
const fs = require('fs');

const URL = 'http://127.0.0.1:8123/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader',
      '--use-gl=angle',
      '--window-size=1280,760',
      '--hide-scrollbars',
      '--mute-audio',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (r) => logs.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 120000 });
  let boot;
  try {
    await page.waitForFunction('window.__boot && window.__boot.ready !== undefined', { timeout: 30000 });
    boot = await page.evaluate(() => window.__boot);
  } catch (e) {
    boot = { ready: false, error: 'timeout waiting __boot' };
  }
  await new Promise((r) => setTimeout(r, 800));
  const snap = await page.evaluate(() => (window.__game ? window.__game.snapshot() : null));
  await page.screenshot({ path: 'review/smoke.png' });

  const out = { boot, snap, logs: logs.slice(0, 60) };
  fs.writeFileSync('review/smoke.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
