const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const url = process.argv[2] || 'http://127.0.0.1:8123/index.html';
const out = process.argv[3] || 'review/debug.png';
const runMs = Number(process.argv[4] || 8000);

(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--use-gl=angle', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  const logs = [];
  p.on('console', (m) => {
    const t = m.text();
    if (/Shader|error|ERROR|WebGLProgram/i.test(t)) logs.push(t.slice(0, 500));
  });
  p.on('pageerror', (e) => logs.push('PAGEERR ' + e.message));
  await p.goto(url, { waitUntil: 'networkidle0' });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  await p.evaluate(() => {
    const g = window.__game;
    g.game.hud.hide();
    g.game.hud.hideTitle();
    g.game.begin();
    g.game.hud.setCountdown(null);
  });
  await wait(runMs);
  const st = await p.evaluate(() => window.__game.snapshot());
  const quality = await p.evaluate(() => window.__game.quality);
  await p.screenshot({ path: out });
  console.log(JSON.stringify({ mode: st.mode, t: st.t, speed: st.speedKmh, drawCalls: st.drawCalls, avgFrameMs: st.avgFrameMs, quality, logs }, null, 2));
  await b.close();
})();
