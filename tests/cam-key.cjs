// Real keyboard path: C walks the four views during a race and is inert on the title.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const title = await p.evaluate(() => window.__game.game.camModes[window.__game.game.camMode].id);
  await p.keyboard.press('c');
  await wait(120);
  const stillTitle = await p.evaluate(() => ({ mode: window.__game.game.mode, cam: window.__game.game.camModes[window.__game.game.camMode].id }));
  await p.evaluate(() => { const g = window.__game.game; g.begin(); g.mode = 'running'; g.countdownT = 0; g.hud.setCountdown(null); });
  const seq = [await p.evaluate(() => window.__game.game.camModes[window.__game.game.camMode].id)];
  for (let i = 0; i < 4; i++) {
    await p.keyboard.press('c');
    await wait(120);
    seq.push(await p.evaluate(() => window.__game.game.camModes[window.__game.game.camMode].id));
  }
  console.log(JSON.stringify({ title, stillTitle, seq, errs }));
  await b.close();
})();
