// Usage: node tests/boat-close.cjs <out.png> [dist] [height] [lateral] [lookAhead] [lookY] [t]
// Hero close-up of the player hull: the frame the material work is judged on.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out, dist = '3.6', height = '1.2', lateral = '-0.9', lookAhead = '0.2', lookY = '0.7', t = '0.02'] = process.argv;

(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const logs = [];
  p.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  await p.evaluate((dist, height, lateral, lookAhead, lookY, t) => {
    const g = window.__game;
    g.photo({ t: Number(t), lateral: 0, headingOffset: 0.35, speed: 0 });
    g.game.photoCamParams = {
      dist: Number(dist), height: Number(height), lateral: Number(lateral),
      lookAhead: Number(lookAhead), lookY: Number(lookY),
    };
    g.boat.input.throttle = 0;
    g.game.pause();
    g.game.hud.showPause(false);
    g.game.hud.hide();
  }, dist, height, lateral, lookAhead, lookY, t);
  await wait(2600);
  await p.screenshot({ path: out });
  console.log(JSON.stringify({ logs: logs.slice(0, 20) }));
  await b.close();
})();
