// node tests/flow-lines.mjs (Node 22.15+). Use the game's actual Three and rock GLB.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';

const app = new URL('../app/', import.meta.url);
registerHooks({ resolve(id, context, next) {
  if (id === 'three') id = new URL('vendor/three.module.js', app).href;
  if (id.startsWith('three/addons/')) id = new URL(id.replace('three/', 'vendor/'), app).href;
  return next(id, context);
} });
// Texture drawing is the only DOM dependency. Mesh geometry and colliders are real.
globalThis.location = { search: '' };
const ctx = new Proxy({}, { get: () => () => ctx });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
GLTFLoader.prototype.load = async function (url, done, progress, fail) {
  const bytes = await readFile(new URL(url, app));
  this.parse(Uint8Array.from(bytes).buffer, '', done, fail);
};
const { Track, TRACK_DEFS } = await import('../app/src/track.js');
const { TrackGameplay } = await import('../app/src/gameplay.js');
const { createRocks } = await import('../app/src/world.js');

assert.equal(new Set(TRACK_DEFS.map(d => JSON.stringify(d.flowLines))).size, 5);
for (const def of TRACK_DEFS) {
  const track = new Track(def);
  const scene = new THREE.Scene();
  const game = new TrackGameplay(scene, track);
  const { colliders } = await createRocks(scene, track);
  const pads = game.turboPads;
  assert.ok(pads.length === 6 || pads.length === 8);
  assert.ok(colliders.length && game.whirlpools.length);
  for (const [i, pad] of pads.entries()) {
    assert.ok(!i || pad.t > pads[i - 1].t);
    assert.ok(game._clearOfKeyPoints(pad.t), `${def.id}: gate/ramp near ${pad.t}`);
    const vertices = pad.mesh.geometry.attributes.position;
    for (let j = 0; j < vertices.count; j++) {
      const p = new THREE.Vector3().fromBufferAttribute(vertices, j).add(pad.mesh.position);
      const proj = track.projectGlobal(p);
      assert.ok(Math.abs(p.y - proj.height - 0.06) < 0.03);
      assert.ok(Math.abs(proj.lateral) < proj.halfWidth - 0.5);
    }
    if (i % 2) continue;
    const end = pads[i + 1];
    // Check the complete racing line plus both half-pads, at sub-metre intervals.
    const length = (end.t - pad.t) * track.length;
    for (let m = -4.5; m <= length + 4.5; m += 0.5) {
      const t = pad.t + m / track.length;
      const f = track.frameAt(t);
      const pos = f.p.addScaledVector(f.right, THREE.MathUtils.lerp(pad.lateral, end.lateral, THREE.MathUtils.clamp(m / length, 0, 1)));
      assert.equal(track.rampSurface(pos), null);
      for (const hazard of [...game.whirlpools, ...game.logs, ...game.patrolBuoys]) {
        assert.ok(Math.abs(track.deltaT(t, hazard.t)) * track.length > 6, `${def.id}: hazard near ${t}`);
      }
      for (const c of colliders) {
        const clearance = Math.hypot(pos.x - c.x, pos.z - c.z) - c.r;
        assert.ok(clearance > 2.3, `${def.id}: rock clearance ${clearance} at ${t}`);
      }
    }
  }

  function drive({ t, lateral }, speed = 25, airborne = false, active = true) {
    const f = track.frameAt(t);
    const boat = { pos: f.p.addScaledVector(f.right, lateral), vel: f.tan.multiplyScalar(speed),
      trackHint: Math.round(t * track.samples), airborne, RADIUS: 1.1 };
    return game.update(1 / 60, 0, boat, active).filter(e => e.type === 'turbo' || e.type.startsWith('line'));
  }
  const types = (...args) => drive(...args).map(e => e.type);
  for (let i = 0; i < pads.length; i += 2) {
    const a = pads[i], b = pads[i + 1];
    if (i) drive({ t: (pads[i - 1].t + a.t) / 2, lateral: 0 });
    const events = drive(a);
    assert.equal(events[0]?.type, 'turbo', `${def.id}: no turbo at ${a.t}`);
    assert.deepEqual(events[1], { type: 'lineStart', side: Math.sign(b.lateral) });
    assert.deepEqual(types(b), ['turbo', 'lineComplete']);
    assert.deepEqual(types(a, -10), []);
    assert.deepEqual(types(a), []);
    assert.deepEqual(types(b), []);
  }
  const [a, b] = pads;
  game.resetLines();
  assert.deepEqual(types(a, 10, false, false), []);
  assert.deepEqual(types(a), ['turbo', 'lineStart']);
  assert.deepEqual(types({ t: b.t + 0.01, lateral: 0 }), ['lineMiss']);
  assert.deepEqual(types(b, -10), []);
  assert.deepEqual(types(b), []);
  game.resetLines();
  drive(a);
  assert.deepEqual(types({ t: a.t - 0.002, lateral: 0 }, -8), ['lineMiss']);
  assert.deepEqual(types(a), []);
  assert.deepEqual(types(b), ['turbo']);
  game.reset();
  drive(a);
  assert.equal(game.breakLine(), true);
  assert.equal(game.breakLine(), false);
  assert.deepEqual(types(b), ['turbo']);
  game.resetLines();
  assert.deepEqual(types(a, 20, true), []);
  assert.deepEqual(types(b), ['turbo']);
  console.log(`${def.id}: ${pads.length / 2} lines OK`);
}
