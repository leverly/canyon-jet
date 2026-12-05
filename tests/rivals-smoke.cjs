const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle',
      '--window-size=1280,760', '--hide-scrollbars', '--mute-audio', '--allow-file-access-from-files'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e.message)));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !t.includes('404')) errors.push(t.slice(0, 400));
    if (t.startsWith('[sandstone]')) console.log(t);
  });

  await page.goto(`${BASE}?q=low&track=redstone`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(400);
  console.log('boot ok');

  const grid = await page.evaluate(() => {
    const g = window.__game;
    return {
      rivals: g.rivals.racers.length,
      racerNames: g.rivals.racers.map((r) => r.name),
      playerStart: { t: +g.game.playerT.toFixed(4), lateral: +g.game.playerSlot.lateral.toFixed(2) },
      rivalStarts: g.rivals.racers.map((r) => ({ n: r.name, t: +r.tNow.toFixed(4), p: +r.progress.toFixed(4) })),
      board: g.game.snapshot().boats,
      rank: g.game.rank,
      boardRows: document.querySelectorAll('#board li').length,
      minimapVisible: !document.getElementById('minimap-panel').classList.contains('hidden'),
      posText: document.getElementById('pos').textContent,
    };
  });
  console.log(JSON.stringify(grid, null, 2));

  await page.click('#start-btn');
  await wait(200);
  await page.screenshot({ path: 'review/rivals-grid.png' });

  // run the deterministic autopilot for ~40 s of sim
  const run = await page.evaluate(() => {
    const g = window.__game;
    g.game.countdownT = 0.01;
    g.step(0.3);
    let steer = 0;
    const samples = [];
    for (let i = 0; i < 800; i++) {
      const sn = g.snapshot();
      if (sn.mode !== 'running') break;
      const aim = g.aimPoint(0.019);
      const diff = Math.atan2(aim.x - sn.pos.x, aim.z - sn.pos.z) - sn.heading;
      let d = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const off = sn.lateral / sn.halfWidth;
      if (Math.abs(off) > 0.45) {
        const c = g.track.pointAt(g.track.wrapT(sn.t + 0.01));
        const cd = Math.atan2(c.x - sn.pos.x, c.z - sn.pos.z) - sn.heading;
        const cdn = ((cd + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        d = d * 0.55 + cdn * 0.45;
      }
      const want = d > 0.02 ? 1 : d < -0.02 ? -1 : 0;
      if (want !== steer) { g.key('KeyA', want === 1); g.key('KeyD', want === -1); steer = want; }
      g.key('KeyW', true);
      g.key('ShiftLeft', Math.abs(d) < 0.1 && sn.nitro > 0.4);
      g.step(0.05);
      if (i % 40 === 0) samples.push({ s: i * 0.05, rank: g.snapshot().rank, player: +g.snapshot().playerProgress.toFixed(3), boats: g.snapshot().boats.map((b) => +b.progress.toFixed(3)) });
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false); g.key('ShiftLeft', false);
    const sn = g.snapshot();
    return { samples, final: { mode: sn.mode, rank: sn.rank, lap: sn.lap, gates: sn.gatesCleared, boats: sn.boats, player: sn.playerProgress } };
  });
  console.log(JSON.stringify(run, null, 2));

  await wait(600);
  await page.screenshot({ path: 'review/rivals-running.png' });

  const hud = await page.evaluate(() => ({
    pos: document.getElementById('pos').textContent,
    board: [...document.querySelectorAll('#board li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    gap: document.getElementById('minimap-gap').textContent,
    rank: document.getElementById('minimap-rank').textContent,
    minimapPixels: (() => {
      const c = document.getElementById('minimap');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonEmpty = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 8) nonEmpty++;
      return nonEmpty;
    })(),
  }));
  console.log(JSON.stringify(hud, null, 2));

  console.log('errors', errors.slice(0, 12));
  fs.writeFileSync('review/rivals-smoke.json', JSON.stringify({ grid, run, hud, errors }, null, 2));
  await browser.close();
})();
