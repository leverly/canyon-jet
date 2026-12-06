// Look down the channel from a high vantage to judge the new elevation profile.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out, track = 'serpent', t = '0.42'] = process.argv;
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  await p.goto(`http://127.0.0.1:8123/index.html?q=high&track=${track}`, { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const info = await p.evaluate((t) => {
    const g = window.__game;
    g.game.begin(); g.game.countdownT = 0.001; g.step(0.2);
    g.boat.reset(Number(t), 0);
    const f = g.track.frameAt(Number(t));
    g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
    g.boat.vel.copy(f.tan).multiplyScalar(18);
    g.game.mode = 'running'; g.game.countdownT = 0;
    g.game.hud.setCountdown(null); g.game.timeLeft = 999;
    g.step(0.3);
    g.game.pause(); g.game.hud.showPause(false); g.game.hud.hide();
    // raise the camera to show the river's rise and fall
    g.game.camera.position.set(g.boat.pos.x - f.tan.x * 26, g.boat.pos.y + 22, g.boat.pos.z - f.tan.z * 26);
    g.game.camera.lookAt(g.boat.pos.x + f.tan.x * 40, g.boat.pos.y + 2, g.boat.pos.z + f.tan.z * 40);
    return { y: +g.boat.pos.y.toFixed(1), grade: +(g.track.slopeAt(Number(t)) * 100).toFixed(1) };
  }, t);
  await wait(1500);
  await p.screenshot({ path: out });
  console.log(JSON.stringify(info));
  await b.close();
})();
