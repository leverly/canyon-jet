// Integration: live grid composition, line scoring, contact effects and camera switches.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:8123/';
const out = 'out/cmp';

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'],
  });
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', err => errors.push(err.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 1500)); });
    await p.setViewport({ width: 1280, height: 720 });
    await p.goto(`${base}?track=redstone&q=high`, { waitUntil: 'networkidle0' });
    await p.waitForFunction(() => window.__boot?.ready || window.__boot?.error);
    assert.deepEqual(errors, []);
    for (const [width, height] of [[1280, 800], [390, 844], [960, 540], [1280, 720]]) {
      await p.setViewport({ width, height });
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const grid = await p.evaluate(async () => {
        const { boat, camera, scene } = window.__game;
        const { Vector3, Raycaster } = await import('three');
        const card = document.querySelector('.title-card');
        const box = card.getBoundingClientRect();
        const heads = ['Marlin', 'Lynx'].map(name => {
          const head = boat.pivot.getObjectByName(`${name} • Helmet`);
          const pos = head.getWorldPosition(new Vector3());
          const ray = new Raycaster(camera.position, pos.clone().sub(camera.position).normalize(), 0, pos.distanceTo(camera.position));
          ray.camera = camera;
          const hit = ray.intersectObjects(scene.children).find(({ object }) => {
            if (!object.isMesh || object.material.transparent) return false;
            for (let o = object; o; o = o.parent) if (!o.visible) return false;
            return true;
          });
          pos.project(camera);
          const x = Math.round((1 + pos.x) * innerWidth / 2);
          const y = Math.round((1 - pos.y) * innerHeight / 2);
          const inFrame = x >= 0 && x < innerWidth && y >= 0 && y < innerHeight;
          const visible = inFrame && (x > box.right || y < box.top) && hit?.object === head;
          return { x, y, hit: hit?.object.name, visible };
        });
        return { heads, overflow: card.scrollHeight - card.clientHeight, start: document.querySelector('#start-btn').getBoundingClientRect().bottom };
      });
      console.log(width, height, grid);
      await p.screenshot({ path: `${out}/grid-${width}x${height}.png` });
      assert.ok(grid.heads.every(h => h.visible));
      assert.ok(grid.start <= height);
      if (width >= 1280) assert.equal(grid.overflow, 0);
    }
    // Compare real deck triangles with the surface that launches the boat.
    const deckError = await p.evaluate(async () => {
      const { Raycaster, Vector3 } = await import('three');
      const { track, scene, painted } = window.__game;
      for (const key of ['sandstone', 'whitewater']) {
        if (!painted.textures[key]?.image?.width) throw new Error(`Missing material map: ${key}`);
      }
      const ramps = scene.getObjectByName('Ramps');
      const down = new Vector3(0, -1, 0);
      let max = 0;
      for (const [i, r] of track.ramps().entries()) {
        const deck = ramps.children[i].children.find(mesh => mesh.material.map);
        for (const fraction of [-0.8, -0.4, 0, 0.4, 0.8]) {
          const pos = r.foot.clone().addScaledVector(r.tan, r.length * 0.5)
            .addScaledVector(r.right, fraction * r.width * 0.5);
          pos.y += 10;
          const hit = new Raycaster(pos, down).intersectObject(deck)[0];
          max = Math.max(max, Math.abs(hit.point.y - track.rampSurface(pos, r).y));
        }
      }
      return max;
    });
    console.log('Maximum deck error (m)', deckError);
    assert.ok(deckError < 0.001);
    await p.keyboard.press('Enter');
    const result = await p.evaluate(() => {
      const g = window.__game;
      const { game, boat, gameplay, track, camera } = g;
      game.countdownT = 0.001;
      g.step(0.05);
      const views = [1, 2, 3, 0].map(i => {
        game.setCamera(i);
        g.step(0.02);
        return boat.pivot.getObjectByName('Marlin • Vest').visible;
      });
      const hit = i => {
        const pad = gameplay.turboPads[i];
        boat.recenter(pad.t, pad.lateral);
        boat.vel.copy(track.frameAt(pad.t).tan).multiplyScalar(15);
        g.step(0.025);
      };
      hit(0);
      const cue = game.hud.el.lineCue.textContent;
      game.pause();
      g.step(0.2);
      game.resume();
      const score = game.score;
      boat.nitro = 0;
      hit(1);
      const bonus = game.score - score - game.combo * 400;
      const refill = boat.nitro;
      hit(2);
      game.recoverToTrack();
      hit(3);
      const lines = game.lines;
      const contact = game.waterDrive();
      boat.airborne = true;
      const air = game.waterDrive();
      boat.airborne = false;
      boat.onRamp = true;
      const ramp = game.waterDrive();
      game.finish('time');
      const resultLines = game.hud.el.resLines.textContent;
      game.collisions = game.bankHits = game.jumps = 5;
      game.restartRun();
      return { views, offset: !!camera.view?.enabled, cue, bonus, refill, lines, resultLines,
        contact, air, ramp, reset: [game.collisions, game.bankHits, game.jumps, game.lines] };
    });
    console.log(result, errors);
    assert.deepEqual(result.views, [true, true, false, true]);
    assert.equal(result.offset, false);
    assert.ok(result.cue.includes('1 / 2'));
    assert.equal(result.bonus, 1200);
    assert.ok(result.refill >= 0.46);
    assert.equal(result.lines, 1);
    assert.equal(result.resultLines, '1');
    assert.ok(result.contact > 0 && !result.air && !result.ramp);
    assert.deepEqual(result.reset, [0, 0, 0, 0]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
