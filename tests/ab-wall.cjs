const puppeteer = require('puppeteer-core');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const [,, out, mode = 'noshadow'] = process.argv;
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
  await p.evaluate((mode) => {
    const g = window.__game;
    g.photo({ t: 0.42, lateral: 0, headingOffset: 0.06 });
    const walls = g.scene.getObjectByName('CanyonWalls');
    if (mode === 'noshadow') {
      g.sun.castShadow = false;
      g.renderer.shadowMap.enabled = false;
    }
    if (mode === 'noreceive') {
      if (walls) walls.receiveShadow = false;
    }
    if (mode === 'nosun') {
      g.sun.intensity = 0;
    }
    return { walls: !!walls };
  }, mode);
  await wait(2400);
  await p.screenshot({ path: out });
  await b.close();
})();
