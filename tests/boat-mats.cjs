// Usage: node tests/boat-mats.cjs — prints merged boat part bounding boxes
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=800,600', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?q=low&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const rows = await p.evaluate(() => {
    const THREE = window.__game.scene.constructor.name; // noop
    const out = [];
    window.__game.boat.pivot.children.forEach((c) => {
      if (!c.isMesh || !c.geometry) return;
      c.geometry.computeBoundingBox();
      const bb = c.geometry.boundingBox;
      const size = {
        x: bb.max.x - bb.min.x, y: bb.max.y - bb.min.y, z: bb.max.z - bb.min.z,
      };
      const tris = c.geometry.index ? c.geometry.index.count / 3 : c.geometry.attributes.position.count / 3;
      out.push({ name: c.material && c.material.name, tris, size, min: bb.min, max: bb.max });
    });
    return out;
  });
  console.log(JSON.stringify(rows, null, 1));
  await b.close();
})();
