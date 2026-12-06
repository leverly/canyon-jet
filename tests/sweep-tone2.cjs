const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { execSync } = require('child_process');
const fs = require('fs');

const combos = [
  { exp: 1.06, hemi: '#d5dbd6', hemiI: 1.0, sun: 2.7, shallow: '#a9dfd0', mid: '#8fcfc3', deep: '#4f8fa6' },
  { exp: 1.12, hemi: '#dcded7', hemiI: 1.0, sun: 2.7, shallow: '#a9dfd0', mid: '#8fcfc3', deep: '#4f8fa6' },
  { exp: 1.12, hemi: '#e2ded2', hemiI: 1.05, sun: 2.85, shallow: '#b7e6d6', mid: '#98d4c8', deep: '#5595ab' },
  { exp: 1.18, hemi: '#e2ded2', hemiI: 1.05, sun: 2.85, shallow: '#b7e6d6', mid: '#98d4c8', deep: '#5595ab' },
];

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
  await wait(1400);

  for (let i = 0; i < combos.length; i++) {
    const c = combos[i];
    await p.evaluate((c) => {
      const g = window.__game;
      g.renderer.toneMappingExposure = c.exp;
      const hemi = g.scene.children.find((o) => o.isHemisphereLight);
      if (hemi) { hemi.color.set(c.hemi); hemi.intensity = c.hemiI; }
      g.sun.intensity = c.sun;
      const u = g.water.mesh.material.uniforms;
      u.uShallow.value.set(c.shallow);
      u.uMid.value.set(c.mid);
      u.uDeep.value.set(c.deep);
    }, c);
    await wait(300);
    const buf = await p.screenshot({ encoding: 'base64' });
    fs.writeFileSync(`/tmp/tune-${i}.png`, Buffer.from(buf, 'base64'));
  }
  console.log('done ' + combos.length);
  await b.close();
})();
