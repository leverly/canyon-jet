const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  const box = await p.evaluate(() => {
    const g = window.__game;
    const info = g.photo({ t: 0.42, lateral: 0, headingOffset: 0.06, speed: 22 });
    g.game.pause();
    g.game.hud.showPause(false);
    return { info, box: g.boatScreenBox() };
  });
  await wait(2000);
  await p.screenshot({ path: 'out/cmp/_r5-photo.png' });
  console.log(JSON.stringify(box));
  await b.close();
})();
