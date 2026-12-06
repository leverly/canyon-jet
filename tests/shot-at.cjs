// Usage: node tests/shot-at.cjs <out.png> <t> [lateral] [headingOffset] [track]
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out, t, lateral = '0', heading = '0.05', track = 'redstone'] = process.argv;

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
  p.on('console', (m) => { if (m.type() === 'error') logs.push(`[error] ${m.text()}`); });
  await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${track}`, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const info = await p.evaluate((t, lateral, heading) => {
    const g = window.__game;
    const i = g.photo({ t: Number(t), lateral: Number(lateral), headingOffset: Number(heading), speed: 22 });
    g.boat.root.position.copy(g.boat.pos);
    g.boat.root.rotation.set(0, g.boat.heading, 0);
    g.game.pause();
    g.game.hud.showPause(false);
    return i;
  }, t, lateral, heading);
  await wait(2600);
  await p.screenshot({ path: out });
  console.log(JSON.stringify({ info, logs: logs.slice(0, 20) }));
  await b.close();
})();
