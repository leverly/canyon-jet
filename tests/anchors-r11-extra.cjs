// Extra round-10 still: a wide basin bend, so S3/S4 (cliffs framing the
// channel, vanishing point) are judged on a frame where the opening is clear of
// the minimap and the near walls.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=ember', { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  const info = await p.evaluate(() => {
    const g = window.__game;
    g.game.hud.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    g.game.countdownT = 0.001;
    // ember at 0.42 is a wide basin stretch (half width ~11 m)
    g.boat.reset(0.42, 0);
    const f = g.track.frameAt(0.42);
    g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
    g.boat.vel.copy(f.tan).multiplyScalar(20);
    g.game.mode = 'running';
    g.game.timeLeft = 999;
    g.step(0.4);
    g.game.pause();
    g.game.hud.showPause(false);
    g.game.hud.setCountdown(null);
    g.game.hud.el.toast.classList.remove('show');
    return { t: g.game.playerT, hw: f.halfWidth, kmh: g.boat.speedKmh() };
  });
  await wait(1500);
  await p.screenshot({ path: 'out/cmp/_r11-open.png' });
  console.log(JSON.stringify({ info, errs }));
  await b.close();
})();
