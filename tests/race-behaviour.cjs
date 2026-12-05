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
      '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });

  await page.goto(`${BASE}?q=low&track=granite`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  await wait(300);

  const out = {};

  // ---- pause freezes the whole field
  await page.evaluate(() => { window.__game.game.begin(); window.__game.game.countdownT = 0.001; });
  await wait(120);
  await page.evaluate(() => { window.__game.step(3); });
  const before = await page.evaluate(() => {
    const g = window.__game;
    return {
      rivals: g.rivals.racers.map((r) => +r.progress.toFixed(4)),
      player: +g.snapshot().playerProgress.toFixed(4),
      playerPos: [g.boat.pos.x, g.boat.pos.z],
      paused: g.game.mode,
    };
  });
  await page.evaluate(() => window.__game.game.pause());
  await page.evaluate(() => { for (let i = 0; i < 120; i++) window.__game.game.update(1 / 120, 10 + i); });
  const during = await page.evaluate(() => {
    const g = window.__game;
    return {
      rivals: g.rivals.racers.map((r) => +r.progress.toFixed(4)),
      player: +g.snapshot().playerProgress.toFixed(4),
      playerPos: [g.boat.pos.x, g.boat.pos.z],
      mode: g.game.mode,
      timeLeft: +g.game.timeLeft.toFixed(2),
    };
  });
  out.pause = { before, during, frozen: JSON.stringify(before.rivals) === JSON.stringify(during.rivals) };
  await page.evaluate(() => window.__game.game.resume());

  // ---- mid-race: some distance covered, rank changes over time
  const mid = await page.evaluate(() => {
    const g = window.__game;
    let steer = 0;
    const ranks = [];
    for (let i = 0; i < 400; i++) {
      const sn = g.snapshot();
      if (sn.mode !== 'running') break;
      const aim = g.aimPoint(0.019);
      const diff = Math.atan2(aim.x - sn.pos.x, aim.z - sn.pos.z) - sn.heading;
      let d = ((diff + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const want = d > 0.02 ? 1 : d < -0.02 ? -1 : 0;
      if (want !== steer) { g.key('KeyA', want === 1); g.key('KeyD', want === -1); steer = want; }
      g.key('KeyW', true);
      if (i % 20 === 0) ranks.push(sn.rank);
      g.step(0.05);
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false);
    const sn = g.snapshot();
    return { ranks, lap: sn.lap, rank: sn.rank, playerProgress: +sn.playerProgress.toFixed(2), boats: sn.boats };
  });
  out.midRace = mid;

  // ---- restart via R: everything back to the grid
  await page.keyboard.press('KeyR');
  await wait(300);
  const after = await page.evaluate(() => {
    const g = window.__game;
    const sn = g.snapshot();
    return {
      mode: sn.mode,
      lap: sn.lap,
      gates: sn.gatesCleared,
      score: sn.score,
      rank: sn.rank,
      playerProgress: +sn.playerProgress.toFixed(4),
      rivals: g.rivals.racers.map((r) => ({ p: +r.progress.toFixed(4), lap: r.lap, fin: r.finished })),
      playerT: +g.game.playerT.toFixed(4),
      counts: g.rivals.racers.map((r) => r.root.visible),
      hudPos: document.getElementById('pos').textContent,
      boardRows: document.querySelectorAll('#board li').length,
    };
  });
  out.restart = after;
  await wait(200);
  await page.screenshot({ path: 'review/race-restart.png' });

  // ---- draw calls with six boats
  const perf = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.info.reset();
    g.renderer.render(g.scene, g.camera);
    return { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
  });
  out.render = perf;

  out.errors = errors.slice(0, 10);
  fs.writeFileSync('review/race-behaviour.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2).slice(0, 4000));
  await browser.close();
})();
