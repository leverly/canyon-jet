const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL = process.argv[2] || 'http://127.0.0.1:8124/index.html?q=low';
const W = Number(process.argv[3] || 960);
const H = Number(process.argv[4] || 540);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: [
      '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle',
      `--window-size=${W},${H + 40}`, '--hide-scrollbars', '--mute-audio',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300));
  });

  const out = { input: { url: URL, viewport: [W, H] }, stages: {}, errors };
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  await wait(600);
  await page.screenshot({ path: 'review/p0-title.png' });
  out.stages.boot = await page.evaluate(() => ({
    quality: window.__game.quality,
    boatSize: window.__game.boat.size,
    gates: window.__game.game.gates.length,
    voicesReady: window.__game.game.audio.voicesReady,
    voices: Object.keys(window.__game.game.audio.voices || {}),
  }));

  // start via real click
  await page.click('#start-btn');
  await wait(700);
  await page.screenshot({ path: 'review/p1-intro.png' });

  // wait for running
  await page.waitForFunction('window.__game.snapshot().mode === "running"', { timeout: 90000 });

  // ---- real keyboard driving segment: pass at least two gates
  await page.keyboard.down('KeyW');
  const realStart = Date.now();
  let lastSnap = null;
  let firstGateShot = false;
  let steer = 0;
  let boost = false;
  while (Date.now() - realStart < 90000) {
    const s = await page.evaluate(() => {
      const g = window.__game;
      return { snap: g.snapshot(), aim: g.aimPoint(0.018) };
    });
    const sn = s.snap;
    lastSnap = sn;
    if (sn.mode !== 'running') break;
    const dx = s.aim.x - sn.pos.x;
    const dz = s.aim.z - sn.pos.z;
    const desired = Math.atan2(dx, dz);
    const diff = norm(desired - sn.heading);
    const wantTurn = diff > 0.035 ? 1 : diff < -0.035 ? -1 : 0;
    const wantBoost = Math.abs(diff) < 0.13 && sn.nitro > 0.35 && sn.speedKmh > 30;
    if (wantTurn !== steer) {
      if (steer === 1) await page.keyboard.up('KeyA');
      if (steer === -1) await page.keyboard.up('KeyD');
      if (wantTurn === 1) await page.keyboard.down('KeyA');
      if (wantTurn === -1) await page.keyboard.down('KeyD');
      steer = wantTurn;
    }
    if (wantBoost !== boost) {
      if (wantBoost) await page.keyboard.down('ShiftLeft');
      else await page.keyboard.up('ShiftLeft');
      boost = wantBoost;
    }
    if (!firstGateShot && sn.gatesCleared >= 1) {
      firstGateShot = true;
      await page.screenshot({ path: 'review/p2-gate1.png' });
      out.stages.firstGate = sn;
    }
    if (sn.gatesCleared >= 2) break;
    await wait(140);
  }
  await page.keyboard.up('KeyW');
  if (steer === -1) await page.keyboard.up('KeyA');
  if (steer === 1) await page.keyboard.up('KeyD');
  if (boost) await page.keyboard.up('ShiftLeft');
  await page.screenshot({ path: 'review/p3-running.png' });
  out.stages.realDriving = lastSnap;

  // ---- pause / resume
  const beforePause = await page.evaluate(() => window.__game.snapshot());
  await page.keyboard.press('KeyP');
  await wait(700);
  const pausedA = await page.evaluate(() => window.__game.snapshot());
  await page.screenshot({ path: 'review/p4-pause.png' });
  await wait(1200);
  const pausedB = await page.evaluate(() => window.__game.snapshot());
  await page.keyboard.press('KeyP');
  await wait(400);
  const resumed = await page.evaluate(() => window.__game.snapshot());
  out.stages.pause = {
    mode: pausedA.mode,
    timeA: pausedA.timeLeft,
    timeB: pausedB.timeLeft,
    frozen: Math.abs(pausedA.timeLeft - pausedB.timeLeft) < 1e-6,
    resumedMode: resumed.mode,
    beforeTime: beforePause.timeLeft,
  };

  // ---- restart via Shift+R (plain R only recovers onto the line)
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.press('KeyR');
  await page.keyboard.up('ShiftLeft');
  await wait(500);
  const afterRestart = await page.evaluate(() => window.__game.snapshot());
  out.stages.restart = {
    mode: afterRestart.mode,
    timeLeft: afterRestart.timeLeft,
    score: afterRestart.score,
    gates: afterRestart.gatesCleared,
    speed: afterRestart.speedKmh,
  };

  // ---- input-driven full run, stepped without per-frame rendering
  await page.evaluate(() => window.__game.step(3.2));
  const sim = await page.evaluate(async () => {
    const g = window.__game;
    const api = g.key;
    const norm = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };
    api('KeyW', true);
    let steer = 0, boost = false;
    let snap = g.snapshot();
    let simSeconds = 0;
    let maxSpeed = 0;
    let collisions = 0;
    while (snap.mode === 'running' && simSeconds < 260) {
      const aim = g.aimPoint(0.019);
      const dx = aim.x - snap.pos.x;
      const dz = aim.z - snap.pos.z;
      const desired = Math.atan2(dx, dz);
      let diff = norm(desired - snap.heading);
      // stay off the walls on the narrow circuits
      if (Math.abs(snap.lateral / snap.halfWidth) > 0.45) {
        const c = g.track.pointAt(g.track.wrapT(snap.t + 0.01));
        const cd = norm(Math.atan2(c.x - snap.pos.x, c.z - snap.pos.z) - snap.heading);
        diff = diff * 0.55 + cd * 0.45;
      }
      const want = diff > 0.02 ? 1 : diff < -0.02 ? -1 : 0;
      if (want !== steer) {
        if (steer === 1) api('KeyA', false);
        if (steer === -1) api('KeyD', false);
        if (want === 1) api('KeyA', true);
        if (want === -1) api('KeyD', true);
        steer = want;
      }
      const wantBoost = Math.abs(diff) < 0.1 && snap.nitro > 0.4;
      if (wantBoost !== boost) { api('ShiftLeft', wantBoost); boost = wantBoost; }
      g.step(0.05);
      simSeconds += 0.05;
      snap = g.snapshot();
      maxSpeed = Math.max(maxSpeed, snap.speedKmh);
      collisions = Math.max(collisions, snap.collisions);
    }
    api('KeyW', false);
    if (steer === -1) api('KeyA', false);
    if (steer === 1) api('KeyD', false);
    if (boost) api('ShiftLeft', false);
    return { snap, simSeconds, maxSpeed, collisions };
  });
  out.stages.fullRun = sim;
  await wait(700);
  await page.screenshot({ path: 'review/p5-result.png' });

  // ---- metrics
  out.metrics = await page.evaluate(async () => {
    const g = window.__game;
    const s = g.snapshot();
    let frames = 0;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - t0;
    return {
      drawCalls: s.drawCalls,
      triangles: s.triangles,
      avgFrameMs: s.avgFrameMs,
      measuredFps: (frames / elapsed) * 1000,
      quality: g.quality,
      renderer: (() => { const gl = g.renderer.getContext(); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; })(),
    };
  });

  fs.writeFileSync('review/playtest.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})();
