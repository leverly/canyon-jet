// Dump per-material local bounding boxes of the player hull (pivot-local,
// before the 0.85 pivot scale). Used to place camera/eye points on real parts.
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?q=low&track=redstone', { waitUntil: 'networkidle0', timeout: 90000 });
  await p.waitForFunction('window.__boot && window.__boot.ready === true', { timeout: 90000 });
  const out = await p.evaluate(async () => {
    const THREE = await import('three');
    const boat = window.__game.boat;
    const rows = [];
    for (const mesh of boat.pivot.children) {
      if (!mesh.isMesh || !mesh.geometry) continue;
      const g = mesh.geometry;
      g.computeBoundingBox();
      const b = g.boundingBox;
      rows.push({
        name: mesh.material.name || '?',
        min: [b.min.x, b.min.y, b.min.z].map((n) => +n.toFixed(2)),
        max: [b.max.x, b.max.y, b.max.z].map((n) => +n.toFixed(2)),
        tris: g.attributes.position.count / 3,
      });
    }
    return { size: boat.size.toArray().map((n) => +n.toFixed(2)), rows };
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
