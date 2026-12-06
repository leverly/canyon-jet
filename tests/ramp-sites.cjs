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
  const tracks = ['redstone', 'granite', 'ember', 'serpent'];
  for (const id of tracks) {
    await p.goto(`http://127.0.0.1:8123/index.html?q=low&track=${id}`, { waitUntil: 'networkidle0', timeout: 90000 });
    await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
    const out = await p.evaluate(() => {
      const g = window.__game;
      const tr = g.track;
      // curvature over a sliding window, as heading change per metre
      const curv = (t) => {
        const a = tr.frameAt(tr.wrapT(t - 0.01)).tan;
        const c = tr.frameAt(tr.wrapT(t + 0.01)).tan;
        const dot = Math.max(-1, Math.min(1, a.x * c.x + a.z * c.z));
        const ang = Math.acos(dot);
        const arc = tr.totalArc * 0.02;
        return ang / arc;
      };
      return {
        id: tr.id,
        length: Math.round(tr.length),
        widths: { min: +Math.min(...tr.widths).toFixed(1), max: +Math.max(...tr.widths).toFixed(1) },
        ramps: tr.ramps().map((r) => ({
          t: r.t,
          lat: +r.lateral.toFixed(1),
          width: +r.width.toFixed(1),
          halfWidth: +tr.halfWidthAt(r.t).toFixed(1),
          curv: +curv(r.t).toFixed(4),
          curvBefore: +curv(tr.wrapT(r.t - 0.02)).toFixed(4),
          y: +r.foot.y.toFixed(1),
        })),
        // straightest 10% of the lap as candidate ramp sites
        straight: (() => {
          const list = [];
          for (let i = 0; i < 100; i++) { const t = i / 100; list.push({ t: +t.toFixed(2), curv: +curv(t).toFixed(4), hw: +tr.halfWidthAt(t).toFixed(1) }); }
          return list.sort((a, b) => a.curv - b.curv).slice(0, 8);
        })(),
      };
    });
    console.log(JSON.stringify(out));
  }
  await b.close();
})();
