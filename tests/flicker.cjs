// Compare consecutive rendered frames on a repeatable high-speed run, not single stills.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const base = process.env.BASE || 'http://127.0.0.1:8123/';
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  try {
    const page = await b.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewport({width: 960, height: 540});
    await page.evaluateOnNewDocument(() => {
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = f => {
        if (f.name !== 'frame') return raf(f);
        window.drawFrame = f;
        if (!window.manual) return raf(f);
      };
      let seed = 19;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    });
    // Metrics are [mean, peak, peak frame]. 'flip' counts pixels with a
    // single-frame brightness reversal greater than 64/255 in either direction.
    const runs = process.argv.slice(2);
    for (const run of runs.length ? runs : ['title', 'drive', 'fp', 'rain', 'inkwell']) {
      const track = run === 'inkwell' ? run : 'redstone';
      await page.goto(`${base}?q=high&track=${track}&w=${run === 'rain' ? 'rain' : 'day'}`);
      await page.waitForFunction(() => window.__boot?.ready || window.__boot?.error);
      await page.evaluate(() => { window.manual = true; });
      const data = await page.evaluate(async run => {
        const { Clock } = await import('three');
        const g = window.__game, { camera, game, boat, weather, water } = g;
        const dt = 1 / 60;
        let time = 2;
        Clock.prototype.getDelta = () => dt;
        performance.now = () => time * 1000;
        if (run !== 'title') {
          game.begin(); game.countdownT = .001;
          if (run === 'fp') game.setCamera(3);
          g.key('KeyW', true); g.key('ShiftLeft', true);
          g.step(1.7);
        }
        const trim = boat.pivot.getObjectByName('Race trim and twin waterjets');
        const normals = trim.geometry.attributes.normal;
        for (let i = 0; i < normals.count; i++) {
          if (!(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) > 0.9)) {
            throw new Error(`Invalid trim normal ${i}`);
          }
        }
        if (run === 'rain') weather.nextLightning = 0.5;
        const sample = document.createElement('canvas');
        const W = sample.width = 320, H = sample.height = 180;
        const ctx = sample.getContext('2d', {willReadFrequently:true});
        const prev = new Float32Array(W*H), prev2 = new Float32Array(W*H);
        const rows = [];
        let boostChanges = 0, lastBoost = boat.boosting;
        let lastMean, lastPitch, lastStep;
        for (let i = 0; i < 100; ++i) {
          time += dt;
          window.drawFrame();
          if (lastBoost !== boat.boosting) boostChanges++;
          lastBoost = boat.boosting;
          ctx.drawImage(g.renderer.domElement, 0, 0, W, H);
          const rgb = ctx.getImageData(0,0,W,H).data;
          let sum = 0, flip = 0, flicker = 0, top = 0, low = 0;
          for (let k = 0; k < W*H; k++) {
            const j = k*4;
            const y = .21*rgb[j]+.72*rgb[j+1]+.07*rgb[j+2];
            const a = y-prev[k], c = prev2[k]-prev[k];
            if (a*c > 0) {
              const d = Math.min(Math.abs(a),Math.abs(c));
              if (d > 24) { if (k < W*H/2) top++; else low++; }
              if (d > 64) flip++;
              flicker += d;
            }
            prev2[k] = prev[k]; prev[k] = y; sum += y;
          }
          const alpha = Number(document.querySelector('#flash')?.style.opacity || 0);
          const mean = sum / (W*H) * (1-alpha) + 255*alpha;
          const pitch = Math.asin(camera.getWorldDirection(boat.forward()).y)*180/Math.PI;
          const step = pitch - lastPitch;
          if (i > 2) rows.push({i, delta:Math.abs(mean-lastMean), mean, top:top/(W*H)*200,low:low/(W*H)*200, flip:flip/(W*H)*100, flicker:flicker/(W*H), jerk:Math.abs(step-lastStep), shake:game.shake});
          lastPitch=pitch; lastMean=mean; lastStep=step;
        }
        if (boostChanges > 3) throw new Error(`Boost toggled ${boostChanges} times`);
        return Object.fromEntries(['mean','delta','top','low','flip','flicker','jerk','shake'].map(key => {
          const vs=rows.map(r=>r[key]); const peak=Math.max(...vs);
          return [key,[+(vs.reduce((a,b)=>a+b,0)/vs.length).toFixed(3),+peak.toFixed(3),rows[vs.indexOf(peak)].i]];
        }));
      }, run);
      console.log(run, JSON.stringify(data));
      assert.deepEqual(errors, []);
      assert.ok(data.mean[0] > 5);
      assert.ok(data.delta[1] < 15, `${run}: sudden full-screen luminance change`);
      assert.ok(data.flip[1] < 15, `${run}: large one-frame reversal`);
    }
  } finally { await b.close(); }
})().catch(e => {console.error(e); process.exitCode=1;});
