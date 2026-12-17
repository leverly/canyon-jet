import * as THREE from 'three';
import { mulberry32 } from './track.js';
import { IS_LOW } from './quality.js';
import { toonMaterial, RAMP_ROCK } from './toon.js';

const { lerp } = THREE.MathUtils;
const palette = (...hex) => hex.map(h => new THREE.Color(h));
const [wet, shale, rust, ochre, clay, sand, glint] = palette(
  '#302833', '#543539', '#863f2b', '#b7653a', '#a14f37', '#d38a51', '#eba970'
);
const [root, pine, olive, sage, lime, rose, blush] = palette(
  '#18211b', '#2c4121', '#536124', '#839337', '#a9ae50', '#ba4659', '#f894a4'
);

// One opaque batch per reach. Colours are painted into the corners: no
// alpha-tested leaf cards, textures or second pass for the cut stone edges.
function batch() {
  const positions = [], colors = [];
  function tri(a, b, c, ca, cb = ca, cc = ca) {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }
  function quad(a, b, c, d, low, high = low) {
    tri(a, b, c, low, low, high);
    tri(a, c, d, low, high, high);
  }
  return { positions, colors, tri, quad };
}

// A broken lip, a long bedding plane, then a diagonal fracture at each end.
// The last pair of points on each section bury the back in the cliff.
function slab({ at, tri, quad, rand }, x, span, front, bottom, top, dip, tone) {
  const cut = rand() * 0.23 + 0.1;
  const bevel = Math.min((top - bottom) * 0.22, 0.045 + rand() * 0.09);
  const face = clay.clone().lerp(ochre, tone);
  const cap = face.clone().lerp(sand, 0.36 + rand() * 0.55);
  const splits = [-1, -1 + cut, rand() * 0.5 - 0.25, 0.64 + rand() * 0.23, 1];
  let prev;
  for (let i = 0; i < splits.length; i++) {
    const u = splits[i], end = i === 0 || i === splits.length - 1;
    const s = x + u * span;
    const z = front + (end ? 0.32 + 0.22 * rand() : rand() * 0.13);
    const y = top + u * dip + rand() * bevel * 0.7;
    const seam = bottom < 0 ? 0.11 + rand() * 0.08 : bottom + 0.09;
    const section = [
      at(s, bottom, z + 0.075),
      at(s, Math.min(seam, y - bevel - 0.05), z),
      at(s, y - bevel, z + 0.025),
      at(s, y, z + 0.11),
      at(s, y + 0.07, 1.18, 0.64),
      at(s, bottom, 1.18, 0.64),
    ];
    const [a, b, c, d, e, f] = section;
    if (end) {
      quad(a, f, e, b, wet, shale);
      tri(b, e, c, shale, rust, rust);
      tri(c, e, d, rust, clay, ochre);
    }
    if (prev) {
      const shade = end || i === 1 ? 0.42 : 0.72 + rand() * 0.28;
      const plane = face.clone().multiplyScalar(shade);
      quad(prev[0], a, b, prev[1], wet, shale);
      quad(prev[1], b, c, prev[2], bottom < 0 ? shale : rust, plane);
      quad(prev[2], c, d, prev[3], plane, rand() < 0.34 ? glint : cap);
      quad(prev[3], d, e, prev[4], cap, rust);
    }
    prev = section;
  }
}

// Overlapping, asymmetric lobes give the scrub a continuous dark silhouette
// behind the finer leaves. Keep the light on one shoulder, not every point.
function scrub({ at, tri, quad, rand }, x, y, z, size) {
  const radius = size * (0.74 + rand() * 0.55);
  const tip = at(x - radius * 0.23, y + size, z + 0.09);
  const light = olive.clone().lerp(sage, rand() * 0.54);
  const phase = rand() * 2;
  const ring = [];
  for (let i = 0; i < 5; i++) {
    const a = phase + i * 2 * Math.PI / 5;
    const dx = radius * Math.cos(a), dz = 0.32 * Math.sin(a);
    ring.push([
      at(x + dx * 0.77, y, z + dz * 0.72),
      at(x + dx, y + size * (0.4 + rand() * 0.38), z + dz),
    ]);
  }
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
    quad(a, c, d, b, root, pine);
    tri(b, d, tip, pine, i % 2 ? olive : pine, light);
  }
}

function foliage(ctx, x, y, scale) {
  const { at, tri, rand } = ctx;
  const base = at(x, y, 0.49);
  const count = IS_LOW ? 5 : 8;
  const lean = rand() * 0.38 - 0.19;
  for (let i = 0; i < count; i++) {
    const u = 2 * i / (count - 1) - 1;
    const len = scale * (0.65 + rand() * 0.54);
    const w = len * (0.08 + rand() * 0.07);
    const dx = (u + lean) * len, dy = len * (1.14 - 0.78 * u * u);
    const z = 0.06 + rand() * 0.34;
    const mid = at(x + dx * 0.51, y + dy * 0.68, z);
    const tip = at(x + dx, y + dy, z + 0.04);
    const bright = rand() < 0.21 ? lime : sage;
    for (const sign of [-1, 1]) {
      const edge = at(x + dx * 0.5 + sign * w, y + dy * 0.59 - u * sign * w, z + 0.1);
      tri(base, edge, mid, pine, olive, sign < 0 ? olive : sage);
      tri(mid, edge, tip, sign < 0 ? olive : sage, olive, bright);
    }
  }
  if (IS_LOW) return;
  // An arching pinnate frond in front of the broad leaves.
  const dir = rand() < 0.5 ? -1 : 1;
  let last = base;
  for (let k = 1; k <= 5; k++) {
    const u = k / 5;
    const sx = x + dir * scale * u, sy = y + scale * u * (1.88 - u);
    const next = at(sx, sy, 0.49 - 0.46 * u);
    for (const sign of [-1, 1]) {
      const w = sign * (0.26 - 0.11 * u) * scale;
      const leaf = at(sx + dir * (scale * 0.13 - w * (1.1 - u)), sy + w, 0.52 - 0.46 * u);
      tri(last, next, leaf, pine, olive, sign > 0 ? lime : sage);
    }
    last = next;
  }
  if (rand() < 0.32) {
    for (let i = -1; i <= 1; i++) {
      const sx = x + i * scale * 0.27;
      const sy = y + scale * (0.79 + rand() * 0.42);
      const flower = at(sx, sy, 0.19);
      const r = scale * (0.09 + rand() * 0.055);
      tri(base, flower, at(sx + r * 0.42, sy, 0.19), pine, sage, olive);
      for (let j = -1; j <= 1; j++) {
        const h = sy + r * (1.53 - Math.abs(j) * 0.64);
        tri(flower, at(sx + r * (j - 0.69), h, 0.15), at(sx + r * (j + 0.6), h, 0.22), rose, blush, blush);
      }
    }
  }
}

export function createShore(track, banks) {
  const group = new THREE.Group();
  group.name = 'SandstoneShore';
  const n = track.samples, length = track.length;
  const reaches = Array.from({ length: 6 }, batch);
  const frames = Array.from({ length: n }, (_, i) => track.frameAt(i / n));
  for (const side of [-1, 1]) {
    const rand = mulberry32(track.def.seed * 541 + side * 137);
    const edge = banks[side];
    // z = 0 is the outside of the playable lane, z = 1 the wall/water
    // intersection. Sample each section independently, even on steep banks.
    function at(s, y, z, extra = 0) {
      const k = ((s / length + 1) % 1) * n;
      const i = Math.floor(k), j = (i + 1) % n, f = k - i;
      const a = frames[i], b = frames[j];
      const bank = lerp(edge[i], edge[j], f);
      const safe = Math.max(lerp(a.halfWidth, b.halfWidth, f) + 0.19, bank - 1.7);
      const room = Math.max(bank - safe, 0.35);
      const off = side * (safe + room * z + extra);
      const p = a.p.clone().lerp(b.p, f);
      p.addScaledVector(a.right, off * (1 - f)).addScaledVector(b.right, off * f);
      p.y += y;
      return p;
    }
    for (let s = 3 + rand() * 6; s < length; s += 6.5 + rand() * 9) {
      const i = Math.round(s / length * n) % n;
      if (edge[i] - frames[i].halfWidth < 0.46) continue;
      if (track.rampDefs.some(r => {
        const d = track.deltaT(r.t, s / length) * length;
        return d > -6 && d < r.length + 6;
      })) continue;
      const ctx = { ...reaches[Math.floor(s / length * reaches.length)], at, rand };
      const span = 1.65 + rand() * 1.26, h = 0.4 + rand() * 0.48;
      const dip = (rand() - 0.5) * 0.21, tone = rand();
      slab(ctx, s, span, 0.03 + rand() * 0.12, -0.42, h, dip, tone);
      const sign = rand() < 0.5 ? -1 : 1;
      if (rand() < 0.74) {
        slab(ctx, s + sign * span * 0.52, span * (0.48 + rand() * 0.54), 0.4, h - 0.19,
          h + 0.28 + rand() * 0.64, dip, tone);
      }
      if (!IS_LOW && rand() < 0.72) {
        slab(ctx, s - sign * span * 1.18, span * 0.58, 0.16, -0.32, 0.35 + rand() * 0.2, dip * 0.5, tone);
      }
      if (rand() < 0.78) {
        const size = 0.65 + rand() * 0.74;
        const x = s - sign * span * 0.39;
        scrub(ctx, x, h - 0.18, 0.69, size);
        scrub(ctx, x - sign * size * 0.68, h - 0.23, 0.55, size * 0.72);
        if (!IS_LOW) scrub(ctx, x + sign * size * 0.57, h - 0.24, 0.51, size * 0.58);
        foliage(ctx, x + (rand() - 0.5) * 1.1, h - 0.08, 0.58 + rand() * 0.62);
      }
    }
  }
  const mat = toonMaterial({ vertexColors: true, side: THREE.DoubleSide, ramp: RAMP_ROCK, gain: 0.89 });
  for (const { positions, colors } of reaches) {
    if (!positions.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
