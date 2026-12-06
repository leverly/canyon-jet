const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8140/index.html';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const drive = (sec) => `(() => {
  const g = window.__game;
  let steer = 0;
  const n = Math.round(${sec} / 0.05);
  const ranks = [];
  for (let i = 0; i < n; i++) {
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
    if (i % 100 === 0) ranks.push(sn.rank);
  }
  g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false); g.key('ShiftLeft', false);
  return ranks;
})()`;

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

  // ---- grid line-up
  out.grid = await page.evaluate(() => {
    const g = window.__game;
    return {
      mode: g.game.mode,
      rank: g.game.rank,
      playerT: +g.game.playerT.toFixed(4),
      playerLateral: +g.game.playerSlot.lateral.toFixed(2),
      rivals: g.rivals.racers.map((r) => ({ name: r.name, t: +r.tNow.toFixed(4), lateral: +r.lineNow.toFixed(2) })),
      hudPos: document.getElementById('pos').textContent,
      boardRows: document.querySelectorAll('#board li').length,
      mapHidden: document.getElementById('minimap-panel').classList.contains('hidden'),
    };
  });

  await page.evaluate(() => { const g = window.__game; g.game.begin(); g.game.countdownT = 0.001; g.step(0.4); });
  await wait(120);
  await page.evaluate(new Function(drive(4)));
  await wait(100);

  // ---- pause freezes the field and the clock
  const before = await page.evaluate(() => {
    const g = window.__game;
    return {
      rivals: g.rivals.racers.map((r) => +r.progress.toFixed(5)),
      player: +g.snapshot().playerProgress.toFixed(5),
      timeLeft: +g.game.timeLeft.toFixed(3),
      rank: g.game.rank,
    };
  });
  await page.evaluate(() => window.__game.game.pause());
  await page.evaluate(() => { for (let i = 0; i < 240; i++) window.__game.game.update(1 / 120, 10 + i / 120); });
  const during = await page.evaluate(() => {
    const g = window.__game;
    return {
      rivals: g.rivals.racers.map((r) => +r.progress.toFixed(5)),
      player: +g.snapshot().playerProgress.toFixed(5),
      timeLeft: +g.game.timeLeft.toFixed(3),
      mode: g.game.mode,
    };
  });
  out.pause = {
    frozen: JSON.stringify(before.rivals) === JSON.stringify(during.rivals)
      && before.player === during.player && before.timeLeft === during.timeLeft,
    mode: during.mode, before, during,
  };
  await page.evaluate(() => window.__game.game.resume());

  // ---- a 25 s stint: rank changes as boats are overtaken
  const ranks = await page.evaluate(new Function(`return ${drive(25)}`));
  out.ranks = {
    series: ranks,
    changed: new Set(ranks).size > 1,
    monotonic: ranks.every((r, i) => i === 0 || r <= ranks[i - 1]),
    boardRows: await page.evaluate(() => [...document.querySelectorAll('#board li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim())),
  };

  // ---- Shift+R restarts the whole field onto the grid
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.press('KeyR');
  await page.keyboard.up('ShiftLeft');
  await wait(400);
  out.restart = await page.evaluate(() => {
    const g = window.__game;
    const sn = g.snapshot();
    return {
      mode: sn.mode, lap: sn.lap, gates: sn.gatesCleared, score: sn.score, rank: sn.rank,
      playerProgress: +sn.playerProgress.toFixed(4),
      rivals: g.rivals.racers.map((r) => ({ p: +r.progress.toFixed(4), lap: r.lap, fin: r.finished })),
      visible: g.rivals.racers.every((r) => r.root.visible),
      hudPos: document.getElementById('pos').textContent,
    };
  });

  out.draws = await page.evaluate(() => {
    const g = window.__game;
    g.renderer.info.reset();
    g.renderer.render(g.scene, g.camera);
    return { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
  });

  out.errors = errors.slice(0, 10);
  fs.writeFileSync('review/race-behaviour.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    grid: out.grid,
    pauseFrozen: out.pause.frozen,
    rankSeries: out.ranks.series,
    rankChanged: out.ranks.changed,
    rankMonotonic: out.ranks.monotonic,
    restart: out.restart,
    draws: out.draws,
    errors: out.errors,
  }, null, 2));
  await browser.close();
})();
