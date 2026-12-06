const puppeteer = require('puppeteer-core');
const fs = require('fs');

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.argv[2] || 'http://127.0.0.1:8123/index.html?q=low&track=granite';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const NORM = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle',
      '--window-size=960,580', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text().slice(0, 300)); });

  await page.goto(BASE, { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction(() => window.__boot && window.__boot.ready === true, { timeout: 90000 });
  await wait(400);
  await page.click('#start-btn');
  await page.evaluate(() => window.__game.step(3.2)); // finish the countdown deterministically
  const out = { errors, checks: {} };

  // ---- 1. drive a bit, then recover: the run must survive
  out.checks.manual = await page.evaluate(() => {
    const NORM = (a) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };
    const g = window.__game;
    // steer down the line for a few seconds so score/gates are non-trivial
    for (let i = 0; i < 160; i++) {
      const sn = g.snapshot();
      const aim = g.aimPoint(0.02);
      const diff = NORM(Math.atan2(aim.x - sn.pos.x, aim.z - sn.pos.z) - sn.heading);
      g.key('KeyW', true);
      g.key('KeyA', diff > 0.03);
      g.key('KeyD', diff < -0.03);
      g.step(0.05);
    }
    g.key('KeyW', false); g.key('KeyA', false); g.key('KeyD', false);
    const before = g.snapshot();
    g.boat.nitro = 0.35;
    const ok = g.recover('manual');
    const after = g.snapshot();
    const f = g.track.frameAt(after.t);
    const headingErr = Math.abs(NORM(after.heading - Math.atan2(f.tan.x, f.tan.z)));
    return {
      returned: ok,
      modeBefore: before.mode, modeAfter: after.mode,
      lap: [before.lap, after.lap],
      score: [before.score, after.score],
      gates: [before.gatesCleared, after.gatesCleared],
      timeLeft: [before.timeLeft, after.timeLeft],
      nitro: +g.boat.nitro.toFixed(3),
      lateral: +after.lateral.toFixed(3),
      headingErr: +headingErr.toFixed(3),
      kmh: +after.speedKmh.toFixed(2),
      lastRecovery: g.game.lastRecovery,
    };
  });

  // ---- 2. real R key: recovery, not restart
  await page.evaluate(() => window.__game.step(0.5));
  out.checks.rKey = await page.evaluate(() => window.__game.snapshot());
  await page.keyboard.press('KeyR');
  await page.evaluate(() => window.__game.step(0.2));
  out.checks.rKeyAfter = await page.evaluate(() => ({
    ...window.__game.snapshot(),
    lastRecovery: window.__game.game.lastRecovery,
  }));

  // ---- 3. T: full restart still available (Shift+R is gone: Shift is boost)
  await page.keyboard.press('KeyT');
  await page.evaluate(() => window.__game.step(0.2));
  out.checks.restart = await page.evaluate(() => window.__game.snapshot());

  // ---- 3b. R while holding Shift must NOT restart the run
  await page.evaluate(() => window.__game.step(3.2));
  await page.keyboard.down('KeyW');
  await page.evaluate(() => window.__game.step(1.5));
  await page.keyboard.up('KeyW');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.press('KeyR');
  await page.keyboard.up('ShiftLeft');
  await page.evaluate(() => window.__game.step(0.2));
  out.checks.shiftR = await page.evaluate(() => ({
    ...window.__game.snapshot(),
    lastRecovery: window.__game.game.lastRecovery,
  }));

  // back to running
  await page.evaluate(() => window.__game.step(3.2));

  // ---- 4. wedge: pinned between a bank rock and the bank, throttle only
  out.checks.wedge = await page.evaluate(() => {
    const g = window.__game;
    const boat = g.boat;
    // narrowest in-channel rock on granite
    let rock = null, pr = null;
    for (const c of g.game.colliders) {
      const p = g.track.projectGlobal({ x: c.x, z: c.z });
      const gap = p.halfWidth - Math.abs(p.lateral) - c.r;
      if (gap < 1.2 && gap > 0 && (!rock || gap < pr._gap)) { rock = c; pr = p; pr._gap = gap; }
    }
    if (!rock) return { error: 'no bank-hugging rock' };
    const maxLat = pr.halfWidth - 1.25;
    const f = g.track.frameAt(pr.t - 0.004);
    boat.pos.copy(f.p).addScaledVector(f.right, Math.sign(pr.lateral) * maxLat);
    boat.pos.y = f.height; boat.prevPos.copy(boat.pos);
    boat.heading = Math.atan2(f.tan.x, f.tan.z);
    boat.vel.set(0, 0, 0);
    boat.trackHint = Math.round(g.track.wrapT(pr.t - 0.004) * g.track.samples);
    boat.nitro = 1;
    g.game.mode = 'running'; g.game.timeLeft = 60; g.game.playerT = pr.t - 0.004;
    const start = g.snapshot();
    g.key('KeyW', true);
    let maxSpeed = 0, coll = 0;
    for (let i = 0; i < 140; i++) { // 7 s
      g.step(0.05);
      const s = g.snapshot();
      maxSpeed = Math.max(maxSpeed, s.speedKmh);
      coll = Math.max(coll, s.collisions);
    }
    g.key('KeyW', false);
    const end = g.snapshot();
    return {
      rock: { lat: +pr.lateral.toFixed(2), hw: +pr.halfWidth.toFixed(2), r: rock.r, maxLat: +maxLat.toFixed(2) },
      moved: +Math.hypot(end.pos.x - start.pos.x, end.pos.z - start.pos.z).toFixed(2),
      dT: +Math.abs(g.track.deltaT(start.t, end.t)).toFixed(4),
      startLat: +start.lateral.toFixed(2), endLat: +end.lateral.toFixed(2),
      maxSpeed: +maxSpeed.toFixed(1), collisions: coll,
      lastRecovery: g.game.lastRecovery,
    };
  });

  // ---- 5. anti-stuck watchdog: seeded near its threshold while pinned
  out.checks.watchdog = await page.evaluate(() => {
    const g = window.__game;
    const boat = g.boat;
    const f = g.track.frameAt(0.3);
    boat.recenter(0.3, 0);
    boat.heading = Math.atan2(f.right.x, f.right.z); // straight into the bank
    boat.vel.set(0, 0, 0);
    g.game.mode = 'running'; g.game.timeLeft = 60; g.game.lastRecovery = null;
    g.game.stuckT = 2.18;
    g.key('KeyW', true);
    for (let i = 0; i < 12; i++) g.step(1 / 60);
    g.key('KeyW', false);
    const s = g.snapshot();
    return {
      lastRecovery: g.game.lastRecovery,
      lateral: +s.lateral.toFixed(3),
      mode: s.mode,
    };
  });

  // ---- verdicts
  const c = out.checks;
  const manual = c.manual;
  const rk = c.rKeyAfter;
  out.verdict = {
    recoverKeepsRun: manual.returned === true && manual.modeAfter === 'running'
      && manual.score[1] === manual.score[0] && manual.gates[1] === manual.gates[0]
      && manual.lap[1] === manual.lap[0]
      && Math.abs(manual.timeLeft[1] - manual.timeLeft[0]) < 0.2,
    recoverOnLine: Math.abs(manual.lateral) < 0.15 && manual.headingErr < 0.05 && manual.kmh < 0.5,
    recoverKeepsNitro: Math.abs(manual.nitro - 0.35) < 1e-6,
    rKeyRecovers: rk.mode === 'running' && rk.lap === manual.lap[1] && rk.score === manual.score[1]
      && rk.gatesCleared === manual.gates[1] && Math.abs(rk.lateral) < 0.2 && rk.lastRecovery === 'manual',
    shiftRRestarts: c.restart.mode === 'countdown' && c.restart.score === 0 && c.restart.gatesCleared === 0,
    shiftRRecoversInstead: c.shiftR.mode === 'running' && c.shiftR.lastRecovery === 'manual'
      && Math.abs(c.shiftR.lateral) < 0.2 && c.shiftR.speedKmh < 0.5,
    wedgeEscapes: !c.wedge.error && c.wedge.moved > 10 && c.wedge.dT > 0.01,
    watchdogRecovers: c.watchdog.lastRecovery === 'auto' && Math.abs(c.watchdog.lateral) < 0.2,
    noErrors: errors.length === 0,
  };
  out.ok = Object.values(out.verdict).every(Boolean);

  fs.writeFileSync('review/recovery.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  process.exit(out.ok ? 0 : 1);
})();
