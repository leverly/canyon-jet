// Real chase-camera stills while driving (what the player actually sees).
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out, t = '0.40', track = 'redstone'] = process.argv;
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
  const jump = process.env.JUMP === '1';
  const info = await p.evaluate((t, jump) => {
    const g = window.__game;
    g.game.hideTitle && g.game.hud.hideTitle();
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
    // optional: run until airborne (for jump stills)
    if (jump) {
      g.key('KeyW', true);
      for (let i = 0; i < 200; i++) { g.step(1 / 120); if (g.boat.airborne && g.boat.airY > 2.6) break; }
      g.key('KeyW', false);
    } else g.step(0.35);
    g.game.pause();
    g.game.hud.showPause(false);
    return { t: g.game.playerT };
  }, t, jump);
  await wait(1600);
  await p.screenshot({ path: out });
  console.log(JSON.stringify({ info, logs }));
  await b.close();
})();
