// Sample region statistics from screenshots through a headless canvas, so we
// can compare the old (Nov 11) art direction with the current build without
// installing an image library. Usage: node tests/sample-pixels.cjs a.png b.png ...
const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const files = process.argv.slice(2);
  const dataUrls = files.map((f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'));
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'],
  });
  const p = await b.newPage();
  await p.goto('about:blank');
  const out = await p.evaluate(async (urls, names) => {
    const res = [];
    for (let i = 0; i < urls.length; i++) {
      const f = names[i];
      const img = new Image();
      img.src = urls[i];
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const { width: w, height: h } = img;
      const region = (x0, y0, x1, y1) => {
        const d = ctx.getImageData(Math.round(x0 * w), Math.round(y0 * h), Math.round((x1 - x0) * w), Math.round((y1 - y0) * h)).data;
        let r = 0, g = 0, bl = 0, n = 0, l2 = 0, sat = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2];
          r += R; g += G; bl += B; n++;
          const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
          l2 += lum * lum;
          const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
          sat += mx === 0 ? 0 : (mx - mn) / mx;
        }
        r /= n; g /= n; bl /= n;
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        return {
          rgb: [r, g, bl].map(Math.round),
          lum: Math.round(lum),
          rms: Math.round(Math.sqrt(l2 / n)),
          sat: +(sat / n).toFixed(3),
        };
      };
      res.push({
        file: f,
        size: [w, h],
        sky: region(0.35, 0.02, 0.65, 0.16),
        wallL: region(0.03, 0.10, 0.26, 0.55),
        wallR: region(0.76, 0.10, 0.97, 0.55),
        far: region(0.40, 0.28, 0.62, 0.42),
        water: region(0.28, 0.72, 0.72, 0.97),
        boat: region(0.44, 0.55, 0.58, 0.75),
        frame: region(0.02, 0.02, 0.98, 0.98),
      });
    }
    return res;
  }, dataUrls, files);
  for (const r of out) console.log(JSON.stringify(r));
  await b.close();
})();
