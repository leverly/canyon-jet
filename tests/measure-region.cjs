// node tests/measure-region.cjs <png> <x0> <y0> <x1> <y1> [...] (fractions)
const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const [,, file, ...rest] = process.argv;
  const boxes = [];
  for (let i = 0; i + 3 < rest.length; i += 4) boxes.push(rest.slice(i, i + 4).map(Number));
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'],
  });
  const p = await b.newPage();
  await p.goto('about:blank');
  const url = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
  const out = await p.evaluate(async (u, boxes) => {
    const img = new Image();
    img.src = u;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const res = [];
    for (const [x0, y0, x1, y1] of boxes) {
      const d = ctx.getImageData(Math.round(x0 * img.width), Math.round(y0 * img.height), Math.round((x1 - x0) * img.width), Math.round((y1 - y0) * img.height)).data;
      let r = 0, g = 0, bl = 0, n = 0, clipped = 0, hist = new Array(8).fill(0);
      for (let i = 0; i < d.length; i += 4) {
        const R = d[i], G = d[i + 1], B = d[i + 2];
        r += R; g += G; bl += B; n++;
        const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        hist[Math.min(7, Math.floor(lum / 32))]++;
        if (Math.max(R, G, B) >= 250) clipped++;
      }
      res.push({
        box: [x0, y0, x1, y1],
        rgb: [r / n, g / n, bl / n].map((v) => Math.round(v)),
        hex: '#' + [r / n, g / n, bl / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
        lum: Math.round(0.2126 * r / n + 0.7152 * g / n + 0.0722 * bl / n),
        clippedPct: +(clipped / n * 100).toFixed(1),
        lumHist8: hist.map((v) => Math.round((v / n) * 100)),
      });
    }
    return res;
  }, url, boxes);
  out.forEach((o) => console.log(JSON.stringify(o)));
  await b.close();
})();
