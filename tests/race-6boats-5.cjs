const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8123/index.html';
const TRACKS = process.argv[3] ? [process.argv[3]] : ['inkwell', 'redstone', 'granite', 'ember', 'serpent'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Same deterministic autopilot as tests/circuits.cjs, extended with rank capture.
const DRIVE = `
  (seconds) => {
    const g = window.__game;
    g.step(0.2);
    let steer = 0;
    const samples = [];
    const steps = Math.round(seconds / 0.05);
    for (let i = 0; i < steps; i++) {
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
      let want = 0;
      if (d > 0.02) want = 1; else if (d < -0.02) want = -1;
      if (want !== steer) {
        g.key('KeyA', want === 1);
        g.key('KeyD', want === -1);
        steer = want;
      }
      g.key('KeyW', true);
      g.key('ShiftLeft', Math.abs(d) < 0.1 && sn.nitro > 0.4);
      g.step(0.05);
      if (i % 100 === 0) samples.push({ s: +(i * 0.05).toFixed(1), rank: sn.rank, lap: sn.lap, boats: sn.boats.map(b => ({ n: b.name, p: +b.progress.toFixed(2), f: b.finished })) });
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false); g.key('ShiftLeft', false);
    return { final: g.snapshot(), samples };
  }
`;

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle',
      '--window-size=960,580', '--hide-scrollbars', '--mute-audio', '--no-first-run', `--user-data-dir=/tmp/r6-${Date.now()}`],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });

  const out = { circuits: {}, errors };
  for (const id of TRACKS) {
    await page.goto(`${BASE}?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 120000 });
    await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
    await wait(250);

    await page.evaluate(() => { window.__game.game.begin(); window.__game.game.countdownT = 0.001; });
    await wait(100);
    const run = await page.evaluate(new Function('sec', `return (${DRIVE})(sec)`), 420);
    const f = run.final;

    const rivals = await page.evaluate(() => {
      const r = window.__game.rivals;
      return r.racers.map((x) => ({
        name: x.name, progress: +x.progress.toFixed(3), lap: x.lap,
        finished: x.finished, finishTime: x.finished ? +x.finishTime.toFixed(1) : null,
        pos: { x: +x.pos.x.toFixed(1), z: +x.pos.z.toFixed(1) },
      }));
    });

    await wait(200);
    await page.screenshot({ path: `review/race-${id}.png` });

    out.circuits[id] = {
      final: {
        mode: f.mode, rank: f.rank, finalRank: f.finalRank, lap: f.lap, gates: f.gatesCleared,
        score: f.score, timeLeft: +f.timeLeft.toFixed(1), lapTimes: f.lapTimes.map((x) => +x.toFixed(1)),
        collisions: f.collisions, bankHits: f.bankHits, finishReason: f.finishReason,
        playerProgress: +f.playerProgress.toFixed(3),
      },
      rivals,
      samples: run.samples,
    };
    console.log(id, JSON.stringify(out.circuits[id].final), 'rivals', rivals.map((r) => `${r.name}:${r.finished ? 'FIN' + r.finishTime : r.progress}`).join(' '));
  }

  out.errors = errors.slice(0, 20);
  fs.writeFileSync('review/race-6boats-5.json', JSON.stringify(out, null, 2));
  console.log('errors', out.errors);
  await browser.close();
})();
