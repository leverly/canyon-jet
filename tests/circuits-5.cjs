const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8123/index.html';
const TRACKS = ['inkwell', 'redstone', 'granite', 'ember', 'serpent'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Deterministic autopilot inside the page: aims down the centreline 0.019 laps
// ahead, biases back to centre when near a wall, boosts on straights.
const DRIVE = `
  (seconds) => {
    const g = window.__game;
    g.step(0.2); // finish the countdown
    let steer = 0;
    const snapshots = [];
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
      if (i % 20 === 0) snapshots.push(sn);
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false); g.key('ShiftLeft', false);
    return { final: g.snapshot(), snapshots: snapshots.map(s => ({ t: s.t, lap: s.lap, gates: s.gatesCleared, kmh: s.speedKmh, lat: s.lateral })) };
  }
`;

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist',
      '--window-size=960,580', '--hide-scrollbars', '--mute-audio', '--no-first-run', `--user-data-dir=/tmp/circ5-${Date.now()}`],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });

  const out = { circuits: {}, errors };
  for (const id of TRACKS) {
    await page.goto(`${BASE}?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    await wait(300);
    const info = await page.evaluate(() => ({
      trackId: window.__game.track.id,
      name: window.__game.track.name,
      length: Math.round(window.__game.track.length),
      samples: window.__game.track.samples,
      gates: window.__game.game.gates.length,
      raceTime: window.__game.game.raceTime,
      lapSeconds: window.__game.track.lapSeconds,
      colliders: window.__game.game.colliders.length,
      minHalfWidth: Math.min(...window.__game.track.widths) / 2,
      maxHalfWidth: Math.max(...window.__game.track.widths) / 2,
      minHeight: Math.min(...window.__game.track.heights),
      maxHeight: Math.max(...window.__game.track.heights),
      cards: document.querySelectorAll('.track-card').length,
      pips: document.querySelectorAll('#pips i').length,
      lapText: document.getElementById('lap').textContent,
    }));

    await page.evaluate(() => { window.__game.game.begin(); window.__game.game.countdownT = 0.001; });
    await wait(120);
    // generous ceiling so a slow autopilot still reaches the finish
    const run = await page.evaluate(new Function('sec', `return (${DRIVE})(sec)`), 420);
    const f = run.final;
    await page.screenshot({ path: `review/circuit-${id}.png` });
    out.circuits[id] = {
      info,
      final: {
        mode: f.mode, lap: f.lap, gates: f.gatesCleared, score: f.score,
        timeLeft: +f.timeLeft.toFixed(1), lapTimes: f.lapTimes.map((x) => +x.toFixed(1)),
        collisions: f.collisions, bankHits: f.bankHits, finishReason: f.finishReason,
      },
      trace: run.snapshots.map((s) => ({ t: +s.t.toFixed(3), lap: s.lap, gates: s.gates, kmh: Math.round(s.kmh) })),
    };
    console.log(id, JSON.stringify(out.circuits[id].final));
  }

  out.errors = errors.slice(0, 20);
  fs.writeFileSync('review/circuits-5.json', JSON.stringify(out, null, 2));
  console.log('errors', out.errors);
  await browser.close();
})();
