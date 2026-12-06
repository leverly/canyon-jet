const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1280,760', '--hide-scrollbars', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720 });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8123/index.html?q=high&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const out = await p.evaluate(() => {
    const g = window.__game;
    const ramp = g.track.ramps()[0];
    const surf0 = g.track.rampSurface(ramp.foot);
    // sample the deck centre line
    const samples = [];
    for (let k = 0; k <= 1.0001; k += 0.1) {
      const pt = ramp.foot.clone().addScaledVector(ramp.tan, k * ramp.length);
      const s = g.track.rampSurface(pt);
      samples.push({ k: +k.toFixed(2), pt: [ +pt.x.toFixed(1), +pt.y.toFixed(1), +pt.z.toFixed(1) ], s: s ? { y: +s.y.toFixed(2), slope: +s.slope.toFixed(3), k: +s.k.toFixed(2) } : null });
    }
    return { ramp: { t: ramp.t, lateral: ramp.lateral, width: ramp.width, length: ramp.length, rise: ramp.rise, foot: [+ramp.foot.x.toFixed(1), +ramp.foot.y.toFixed(1), +ramp.foot.z.toFixed(1)] }, surf0, samples };
  });
  console.log(JSON.stringify(out, null, 2));
  await b.close();
})();
