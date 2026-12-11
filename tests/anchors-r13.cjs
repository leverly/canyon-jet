// Round-12 anchor capture: re-shoot after the cel circuit build.
// Writes out/cmp/_r13-*.png full frames; crop.py then cuts one file per [S] anchor.
const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://127.0.0.1:8123/index.html';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function boot(browser, url) {
  const p = await browser.newPage();
  await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e.message)));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) errs.push(m.text().slice(0, 200)); });
  await p.goto(url, { waitUntil: 'networkidle0', timeout: 120000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 120000 });
  return { p, errs };
}

// hold throttle until the autopilot reaches `t` (fraction of lap)

const clearToast = `window.__game.game.hud.el.toast.classList.remove('show');`;

const DRIVE_TO = `
  (targetT) => {
    const g = window.__game;
    const api = g.key;
    const norm = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
    g.game.hideTitle && g.game.hud.hideTitle();
    if (g.game.mode === 'title') g.game.begin();
    const snap0 = g.snapshot();
    let snap = snap0, sim = 0, steer = 0, boost = false, laps0 = snap0.lap;
    api('KeyW', true);
    while (sim < 120) {
      const t = g.snapshot().t;
      if (t >= targetT && g.snapshot().lap === laps0) break;
      const aim = g.aimPoint(0.019);
      const desired = Math.atan2(aim.x - snap.pos.x, aim.z - snap.pos.z);
      const diff = norm(desired - snap.heading);
      const want = diff > 0.02 ? 1 : diff < -0.02 ? -1 : 0;
      if (want !== steer) {
        if (steer === 1) api('KeyA', false); if (steer === -1) api('KeyD', false);
        if (want === 1) api('KeyA', true); if (want === -1) api('KeyD', true);
        steer = want;
      }
      const wb = Math.abs(diff) < 0.1 && snap.nitro > 0.4;
      if (wb !== boost) { api('ShiftLeft', wb); boost = wb; }
      g.step(0.05); sim += 0.05; snap = g.snapshot();
    }
    api('KeyW', false); api('KeyA', false); api('KeyD', false); api('ShiftLeft', false);
    return { t: snap.t, kmh: snap.speedKmh, lap: snap.lap, mode: snap.mode };
  }
`;

(async () => {
  const b = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist',
      '--window-size=1280,760', '--hide-scrollbars', '--mute-audio', '--no-first-run', `--user-data-dir=/tmp/anchor13-${Date.now()}` ],
  });
  const report = {};

  // ---- 1. title screen with the reference key art behind it
  {
    const { p, errs } = await boot(b, `${BASE}?q=high&track=redstone`);
    await wait(1600);
    await p.screenshot({ path: 'out/cmp/_r13-title.png' });
    // title card hidden: hero framing of the world only
    await p.evaluate(() => window.__game.game.hud.hideTitle());
    await wait(900);
    await p.screenshot({ path: 'out/cmp/_r13-hero.png' });
    report.title = errs;
    await p.close();
  }

  // ---- 2. driving: a mid-course chase frame
  {
    const { p, errs } = await boot(b, `${BASE}?q=high&track=redstone`);
    await wait(600);
    report.drive = await p.evaluate(new Function('return (' + DRIVE_TO + ')(0.62)'));
    await p.evaluate(clearToast);
    await wait(500);
    await p.screenshot({ path: 'out/cmp/_r13-drive.png' });
    report.driveErrs = errs;
    await p.close();
  }

  // ---- 3. detail frame at a narrow gorge (boat + walls + water in one shot)
  {
    const { p, errs } = await boot(b, `${BASE}?q=high&track=granite`);
    await wait(600);
    report.detail = await p.evaluate(() => {
      const g = window.__game;
      g.game.hud.hideTitle && g.game.hud.hideTitle();
      if (g.game.mode === 'title') g.game.begin();
      g.game.countdownT = 0.001;
      g.boat.reset(0.30, 0);
      const f = g.track.frameAt(0.30);
      g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
      g.boat.vel.copy(f.tan).multiplyScalar(14);
      g.game.mode = 'running';
      g.game.timeLeft = 999;
      g.step(0.4);
      g.game.pause();
      g.game.hud.showPause(false);
      // drop the countdown numeral: the detail anchor measures rock, water and
      // hull, and a big "3" over the channel would sit on top of all three
      g.game.countdownT = 0;
      g.game.hud.setCountdown(null);
      return { t: g.game.playerT, kmh: g.boat.speedKmh() };
    });
    await p.evaluate(clearToast);
    await wait(1500);
    await p.screenshot({ path: 'out/cmp/_r13-detail.png' });
    report.detailErrs = errs;
    await p.close();
  }

  // ---- 4. ramp: on the approach, deck and lip in frame
  {
    const { p, errs } = await boot(b, `${BASE}?q=high&track=redstone`);
    await wait(600);
    report.ramp = await p.evaluate(() => {
      const g = window.__game;
      const ramp = g.track.ramps()[0];
      const t = g.track.wrapT(ramp.t - 0.012);
      const f = g.track.frameAt(t);
      g.game.hud.hideTitle && g.game.hud.hideTitle();
      if (g.game.mode === 'title') g.game.begin();
      g.game.countdownT = 0.001;
      g.boat.reset(t, 0);
      g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
      g.boat.vel.copy(f.tan).multiplyScalar(18);
      g.game.mode = 'running';
      g.game.timeLeft = 999;
      g.step(0.25);
      g.game.pause();
      g.game.hud.showPause(false);
      return { t, rampT: ramp.t, air: g.boat.airborne, airY: g.boat.airY };
    });
    await p.evaluate(clearToast);
    await wait(1500);
    await p.screenshot({ path: 'out/cmp/_r13-ramp.png' });
    report.rampErrs = errs;
    await p.close();
  }

  // ---- 5. night and rain
  for (const w of ['night', 'rain']) {
    const { p, errs } = await boot(b, `${BASE}?q=high&track=redstone&w=${w}`);
    await wait(600);
    report[w] = await p.evaluate(() => {
      const g = window.__game;
      g.game.hud.hideTitle && g.game.hud.hideTitle();
      if (g.game.mode === 'title') g.game.begin();
      g.game.countdownT = 0.001;
      g.boat.reset(0.52, 0);
      const f = g.track.frameAt(0.52);
      g.boat.heading = Math.atan2(f.tan.x, f.tan.z);
      g.boat.vel.copy(f.tan).multiplyScalar(16);
      g.game.mode = 'running';
      g.game.timeLeft = 999;
      g.step(0.35);
      g.game.pause();
      g.game.hud.showPause(false);
      g.game.countdownT = 0;
      g.game.hud.setCountdown(null);
      return { weather: g.weather.name, mode: g.game.mode };
    });
    await p.evaluate(clearToast);
    await wait(1500);
    await p.screenshot({ path: `out/cmp/_r13-${w}.png` });
    report[`${w}Errs`] = errs;
    await p.close();
  }

  // ---- 6. reference viewer (the supplied still, full screen)
  {
    const { p, errs } = await boot(b, `${BASE}?q=high&view=ref`);
    await wait(1500);
    await p.screenshot({ path: 'out/cmp/_r13-refviewer.png' });
    report.ref = await p.evaluate(() => ({
      open: !document.getElementById('ref-viewer').classList.contains('hidden'),
      img: (() => { const i = document.querySelector('#ref-viewer img'); return i ? { w: i.naturalWidth, h: i.naturalHeight } : null; })(),
    }));
    report.refErrs = errs;
    await p.close();
  }

  console.log(JSON.stringify(report, null, 2));
  await b.close();
})();
