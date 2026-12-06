const puppeteer = require('puppeteer-core');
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
  const out = await p.evaluate(() => {
    const g = window.__game;
    const ramps = g.track.ramps();
    const grp = g.scene.getObjectByName('Ramps');
    const r0 = ramps[0];
    const info = ramps.map((r) => ({ t: r.t, foot: [r.foot.x, r.foot.y, r.foot.z], tan: [r.tan.x, r.tan.z], len: r.length, width: r.width }));
    let meshInfo = null;
    if (grp) {
      const g0 = grp.children[0];
      const box = new (window.__game.scene.constructor.prototype.constructor === Object ? Object : Object)();
      meshInfo = { children: grp.children.length, visible: grp.visible, pos: [g0.position.x, g0.position.y, g0.position.z], rotY: g0.rotation.y, meshes: g0.children.length };
    }
    return { ramps: info, group: meshInfo };
  });
  console.log(JSON.stringify(out, null, 2));
  await b.close();
})();
