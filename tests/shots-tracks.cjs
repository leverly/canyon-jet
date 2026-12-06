// Drive each circuit and capture a normal chase view + a ramp approach.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TRACKS = ['redstone', 'granite', 'ember', 'serpent'];
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  for (const id of TRACKS) {
    const p = await b.newPage();
    await p.setViewport({ width: 1280, height: 720 });
    const logs = [];
    p.on('pageerror', (e) => logs.push(e.message));
    await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    // straight-on view before the first ramp
    await p.evaluate(() => {
      const g = window.__game;
      const ramp = g.track.ramps()[0];
      const t = g.track.wrapT(ramp.t - 0.018);
      g.photo({ t, lateral: 0, headingOffset: 0.02 });
      g.boat.root.position.copy(g.boat.pos);
    g.boat.root.rotation.set(0, g.boat.heading, 0);
    g.game.pause(); // freeze the still on the ramp approach
      g.game.hud.showPause(false);
    });
    await wait(2400);
    await p.screenshot({ path: `review/new-${id}.png` });
    console.log(id, JSON.stringify(logs));
    await p.close();
  }
  await b.close();
})();
