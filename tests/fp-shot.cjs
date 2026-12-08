// First-person cockpit stills for review.
// Usage: node tests/fp-shot.cjs out.png [t] [track] [mode]
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out = 'review/fp.png', t = '0.40', track = 'redstone', mode = '3'] = process.argv;
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const logs = [];
  p.on('pageerror', (e) => logs.push(e.message));
  await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${track}`, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const info = await p.evaluate((t, mode) => {
    const g = window.__game;
    g.game.hud.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    const T = Number(t);
    g.boat.reset(T, 0);
    const f = g.track.frameAt(T);
    g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
    g.boat.vel.copy(f.tan).multiplyScalar(20);
    g.boat.nitro = 1;
    g.game.mode = 'running';
    g.game.countdownT = 0;
    g.game.hud.setCountdown(null);
    g.game.timeLeft = 999;
    g.game.setCamera(Number(mode));
    g.step(0.6);
    g.game.pause();
    g.game.hud.showPause(false);
    return { cam: g.game.camModes[g.game.camMode].id, fov: g.camera.fov, eye: g.camera.position.toArray().map((n) => +n.toFixed(2), ), boat: g.boat.pos.toArray().map((n) => +n.toFixed(2)) };
  }, t, mode);
  await wait(1600);
  await p.screenshot({ path: out });
  console.log(JSON.stringify({ info, logs }));
  await b.close();
})();
