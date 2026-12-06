const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// sweep exposure and water gain, measure region means against the reference
const REF = { water: [150, 165, 165], left: [66, 55, 49], right: [86, 51, 42] };
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  await p.evaluate(() => window.__game.photo({ t: 0.42, lateral: 0, headingOffset: 0.06 }));
  await wait(1500);

  const grid = [];
  for (const exp of [0.97, 1.15, 1.35, 1.55]) {
    for (const gain of [1.0, 1.5, 2.0]) {
      await p.evaluate((exp, gain) => {
        const g = window.__game;
        g.renderer.toneMappingExposure = exp;
        const u = g.water.mesh.material.uniforms;
        u.uShallow.value.set('#7ec7ba').multiplyScalar(gain);
        u.uMid.value.set('#71b0aa').multiplyScalar(gain);
        u.uDeep.value.set('#376885').multiplyScalar(gain);
      }, exp, gain);
      await wait(260);
      const buf = await p.screenshot({ encoding: 'base64' });
      grid.push({ exp, gain, b64: buf });
    }
  }
  const fs = require('fs');
  grid.forEach((g, i) => fs.writeFileSync(`/tmp/sweep-${g.exp}-${g.gain}.png`, Buffer.from(g.b64, 'base64')));
  console.log(JSON.stringify(grid.map((g) => ({ exp: g.exp, gain: g.gain }))));
  await b.close();
})();
