import * as THREE from 'three';

// ------------------------------------------------------------------ circuits
// Every circuit is a closed loop: the boat crosses the start/finish line once
// per lap and the race lasts RACE_LAPS laps. Control points carry an elevation
// (y) so the channel climbs, drops, and narrows into gorges.

export const RACE_LAPS = 3;

export const TRACK_DEFS = [
  {
    id: 'redstone',
    name: 'REDSTONE LOOP',
    tag: '流畅的 S 弯与缓坡 —— 适合第一次进峡谷',
    difficulty: 'BALANCED',
    lapSeconds: 54,
    seed: 11,
    width: { base: 14.6, amps: [3.1, 2.0, 1.4], min: 9.6, max: 21.0 },
    ramps: [
      { t: 0.48, side: 0, width: 6.4, length: 7.2, rise: 1.95 },
      { t: 0.83, side: 0, width: 6.0, length: 6.8, rise: 1.75 },
    ],
    points: [
      [172, 35, 0], [132, 144, 4], [18, 159, 8], [-101, 178, 10], [-156, 71, 6],
      [-206, -42, 1], [-107, -116, -3], [-23, -197, -5], [82, -145, -2], [166, -76, 2],
    ],
  },
  {
    id: 'granite',
    name: 'GRANITE NARROWS',
    tag: '两段窄峡 + 连续急弯，撞一次岸就要丢两秒',
    difficulty: 'TECHNICAL',
    lapSeconds: 50,
    seed: 23,
    width: { base: 12.6, amps: [2.9, 2.4, 1.8], min: 8.2, max: 18.4 },
    ramps: [
      { t: 0.23, side: 0, width: 5.6, length: 7.2, rise: 1.9 },
      { t: 0.43, side: 0, width: 5.4, length: 6.8, rise: 1.75 },
    ],
    points: [
      [165, 33, -2], [99, 96, 3], [41, 175, 8], [-49, 138, 12], [-149, 115, 14],
      [-155, 13, 9], [-152, -80, 2], [-65, -115, -2], [10, -182, -4], [87, -120, -1],
      [164, -64, 1],
    ],
  },
  {
    id: 'ember',
    name: 'EMBER BASIN',
    tag: '宽阔水面、长直道与大回环 —— 氮气全开的赛道',
    difficulty: 'FAST',
    lapSeconds: 66,
    seed: 37,
    width: { base: 17.8, amps: [3.8, 2.3, 1.6], min: 11.8, max: 26.0 },
    ramps: [
      { t: 0.25, side: 0, width: 6.6, length: 7.6, rise: 1.95 },
      { t: 0.50, side: 0, width: 6.2, length: 7.0, rise: 1.85 },
    ],
    points: [
      [201, 41, -3], [130, 196, 1], [-42, 208, 5], [-200, 133, 8],
      [-202, -41, 6], [-126, -190, 2], [40, -196, -2], [183, -122, -5],
    ],
  },
  {
    id: 'serpent',
    name: 'SERPENT COIL',
    tag: '高差最大、连续弯最多 —— 只有老手能在三圈里不撞',
    difficulty: 'EXPERT',
    lapSeconds: 62,
    seed: 53,
    width: { base: 13.6, amps: [3.5, 2.8, 2.0], min: 8.4, max: 20.0 },
    ramps: [
      { t: 0.47, side: 0, width: 5.4, length: 7.2, rise: 1.9 },
      { t: 0.30, side: 0, width: 5.2, length: 6.8, rise: 1.75 },
    ],
    points: [
      [188, 38, -8], [126, 123, 0], [46, 199, 9], [-61, 171, 14], [-165, 127, 11],
      [-185, 16, 3], [-173, -91, -4], [-84, -148, 6], [11, -202, 11], [108, -144, 6],
      [181, -70, -2],
    ],
  },
];

export const TRACK_IDS = TRACK_DEFS.map((d) => d.id);

export function trackDefFromUrl() {
  const id = new URLSearchParams(location.search).get('track');
  return TRACK_DEFS.find((d) => d.id === id) || TRACK_DEFS[0];
}

const TWO_PI = Math.PI * 2;

export class Track {
  constructor(def = TRACK_DEFS[0]) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.lapSeconds = def.lapSeconds;
    this.widthFn = def.width;
    this.rampDefs = def.ramps || [];

    const pts = def.points.map(([x, z, y = 0]) => new THREE.Vector3(x, y, z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    this.length = this.curve.getLength();

    this.samples = Math.max(700, Math.round(this.length / 0.95));
    this.pts = [];
    this.tans = [];
    this.tangs3 = [];
    this.rights = [];
    this.widths = [];
    this.heights = [];
    this.slopes = [];
    this.arc = [0];

    for (let i = 0; i < this.samples; i++) {
      const t = i / this.samples;
      const p = this.curve.getPointAt(t);
      const tan3 = this.curve.getTangentAt(t);
      const tan = new THREE.Vector3(tan3.x, 0, tan3.z).normalize();
      const right = new THREE.Vector3(tan.z, 0, -tan.x);
      this.pts.push(p);
      this.tans.push(tan);
      this.tangs3.push(tan3);
      this.rights.push(right);
      this.widths.push(this.widthAt(t));
      this.heights.push(p.y);
      this.slopes.push(tan3.y / Math.max(0.001, Math.hypot(tan3.x, tan3.z)));
      if (i > 0) this.arc.push(this.arc[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    }
    // close the loop
    this.arc.push(this.arc[this.samples - 1] + this.pts[0].distanceTo(this.pts[this.samples - 1]));
    this.totalArc = this.arc[this.samples];

    this.finishT = 0.012;
    this.startT = 0.022;
  }

  widthAt(t) {
    const w = this.widthFn;
    const a = TWO_PI * t;
    const base = w.base
      + w.amps[0] * Math.sin(a * 3 + 0.7)
      + w.amps[1] * Math.sin(a * 5 + 2.1)
      + w.amps[2] * Math.sin(a * 8 + 4.3);
    // gentler, wider water at the start/finish straight
    const straight = 1 - Math.min(1, Math.min(t, 1 - t) / 0.045);
    const v = base * (1 + straight * 0.24);
    return Math.max(w.min, Math.min(w.max, v));
  }

  halfWidthAt(t) {
    return this.widthAt(t) * 0.5;
  }

  wrapT(t) {
    return ((t % 1) + 1) % 1;
  }

  // signed shortest difference b - a on the loop, in (-0.5, 0.5]
  deltaT(a, b) {
    let d = b - a;
    while (d > 0.5) d -= 1;
    while (d <= -0.5) d += 1;
    return d;
  }

  pointAt(t) {
    return this.curve.getPointAt(this.wrapT(t));
  }

  heightAt(t) {
    return this.curve.getPointAt(this.wrapT(t)).y;
  }

  slopeAt(t) {
    const tan3 = this.curve.getTangentAt(this.wrapT(t));
    return tan3.y / Math.max(0.001, Math.hypot(tan3.x, tan3.z));
  }

  frameAt(t) {
    const tt = this.wrapT(t);
    const p = this.curve.getPointAt(tt);
    const tan3 = this.curve.getTangentAt(tt);
    const tan = new THREE.Vector3(tan3.x, 0, tan3.z).normalize();
    const right = new THREE.Vector3(tan.z, 0, -tan.x);
    return {
      p,
      tan,
      right,
      height: p.y,
      slope: tan3.y / Math.max(0.001, Math.hypot(tan3.x, tan3.z)),
      halfWidth: this.halfWidthAt(tt),
    };
  }

  // Nearest point on the centreline. Closed loop: the search window wraps.
  // Per-frame callers pass a small window: where a hairpin brings two legs of
  // the loop close together a wide search can snap to the wrong leg and
  // teleport the boat. The hint wins unless it is clearly stale.
  project(pos, hintIndex = 0, windowSize = 80) {
    const n = this.samples;
    const px = pos.x, pz = pos.z;
    let best = ((hintIndex % n) + n) % n;
    let bestD = Infinity;
    for (let k = -windowSize; k <= windowSize; k++) {
      const i = ((best + k) % n + n) % n;
      const pt = this.pts[i];
      const dx = pt.x - px, dz = pt.z - pz;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // stale hint (teleport, reset): coarse global pass, then refine locally
    if (bestD > 900) {
      for (let i = 0; i < n; i += 5) {
        const pt = this.pts[i];
        const dx = pt.x - px, dz = pt.z - pz;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      for (let k = -6; k <= 6; k++) {
        const i = ((best + k) % n + n) % n;
        const pt = this.pts[i];
        const dx = pt.x - px, dz = pt.z - pz;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
    let bestT = best / n;
    let bestPoint = this.pts[best];
    let bestDist = Math.sqrt(bestD);
    for (const j of [best - 1, best]) {
      const a = this.pts[((j % n) + n) % n];
      const b = this.pts[((j + 1) % n + n) % n];
      const abx = b.x - a.x, abz = b.z - a.z;
      const len2 = abx * abx + abz * abz;
      if (len2 < 1e-8) continue;
      let u = ((px - a.x) * abx + (pz - a.z) * abz) / len2;
      u = THREE.MathUtils.clamp(u, 0, 1);
      const qx = a.x + abx * u, qz = a.z + abz * u;
      const d = Math.hypot(qx - px, qz - pz);
      if (d < bestDist) {
        bestDist = d;
        bestPoint = a.clone().lerp(b, u);
        bestT = (((j + u) % n) + n) / n;
      }
    }
    bestT = this.wrapT(bestT);
    const tan = this.tans[best];
    const right = this.rights[best];
    const lateral = (px - bestPoint.x) * right.x + (pz - bestPoint.z) * right.z;
    return {
      index: best,
      t: bestT,
      point: bestPoint,
      tangent: tan,
      right,
      lateral,
      halfWidth: this.halfWidthAt(bestT),
      distance: bestDist,
      height: bestPoint.y,
    };
  }

  // Global nearest sample; used at reset / when teleporting.
  projectGlobal(pos) {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.samples; i++) {
      const pt = this.pts[i];
      const dx = pt.x - pos.x, dz = pt.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return this.project(pos, best, 24);
  }

  placeAt(t, lateral, out = new THREE.Object3D(), yawOffset = 0) {
    const f = this.frameAt(t);
    out.position.copy(f.p).addScaledVector(f.right, lateral);
    out.rotation.y = Math.atan2(f.tan.x, f.tan.z) + yawOffset;
    return out;
  }

  bankPoint(t, side, extra = 0) {
    const f = this.frameAt(t);
    return f.p.clone().addScaledVector(f.right, side * (f.halfWidth + extra));
  }

  // Checkpoint positions as fractions of a lap. The finish line is separate.
  checkpointTs(count) {
    const ts = [];
    const start = 0.095;
    const end = 0.905;
    for (let i = 0; i < count; i++) ts.push(start + (end - start) * (i / (count - 1)));
    return ts;
  }

  // ---- launch ramps -------------------------------------------------------
  // Each ramp is a floating timber jump in the channel. `t` is its foot; the
  // deck climbs to `rise` over `length` metres and the boat leaves the lip with
  // the slope of the deck. `side` is a lateral offset in [-1, 1] of half-width.
  ramps() {
    if (this._ramps) return this._ramps;
    this._ramps = this.rampDefs.map((d) => {
      const f = this.frameAt(d.t);
      const lat = (d.side || 0) * f.halfWidth;
      const width = Math.min(d.width, f.halfWidth * 1.45);
      return {
        t: d.t,
        lateral: lat,
        width,
        length: d.length,
        rise: d.rise,
        foot: f.p.clone().addScaledVector(f.right, lat),
        tan: f.tan.clone(),
        right: f.right.clone(),
        yaw: Math.atan2(f.tan.x, f.tan.z),
      };
    });
    return this._ramps;
  }

  // Height of a ramp deck at a world position, or null when the boat is not on
  // a deck. Used to lift the hull onto the jump and to launch it off the lip.
  rampSurface(pos, ramp = null) {
    const list = ramp ? [ramp] : this.ramps();
    for (const r of list) {
      const rel = pos.clone().sub(r.foot);
      const along = rel.dot(r.tan);
      if (along < 0 || along > r.length) continue;
      const lateral = Math.abs(rel.dot(r.right));
      const halfW = r.width * 0.5;
      // taper the edges so a hull clipping the side is not snapped upward
      if (lateral > halfW) continue;
      const edge = 1 - Math.pow(lateral / halfW, 3);
      const k = along / r.length;
      // the deck rises like k^1.35 and drops a little at the lip for a kicker
      const deck = r.rise * Math.pow(k, 1.35) * edge;
      const slope = Math.atan((r.rise * 1.35 * Math.pow(Math.max(k, 0.001), 0.35)) / r.length);
      return { y: r.foot.y + deck, slope, k, ramp: r };
    }
    return null;
  }
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
