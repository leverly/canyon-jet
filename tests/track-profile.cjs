// node tests/track-profile.cjs  -- elevation / grade / ramp summary per circuit
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  const out = {};
  for (const id of ['redstone', 'granite', 'ember', 'serpent']) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    out[id] = await p.evaluate(() => {
      const t = window.__game.track;
      const hs = t.heights;
      const sl = t.slopes;
      // count crests: local maxima of height with a real drop after them
      let crests = 0;
      for (let i = 1; i < hs.length - 1; i++) {
        const prev = hs[(i - 1 + hs.length) % hs.length];
        const next = hs[(i + 1) % hs.length];
        if (hs[i] > prev && hs[i] >= next) {
          // measure the drop over the next 30 samples (~28 m)
          const later = hs[(i + 30) % hs.length];
          if (hs[i] - later > 4) crests++;
        }
      }
      return {
        length: Math.round(t.length),
        minH: +Math.min(...hs).toFixed(1),
        maxH: +Math.max(...hs).toFixed(1),
        maxGradePct: +(Math.max(...sl.map(Math.abs)) * 100).toFixed(1),
        crests,
        ramps: t.ramps().length,
        rampTs: t.ramps().map((r) => +r.t.toFixed(2)),
      };
    });
  }
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
