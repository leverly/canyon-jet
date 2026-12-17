import * as THREE from 'three';

// ------------------------------------------------------------------ circuits
// Every circuit is a closed loop: the boat crosses the start/finish line once
// per lap and the race lasts RACE_LAPS laps. Control points carry an elevation
// (y) so the channel climbs, drops, and narrows into gorges.

export const RACE_LAPS = 3;

// `elev` is the height of the river surface at 16 evenly spaced stations round
// the lap (t = 0, 1/16, ... 15/16). It is interpolated separately from the
// plan, so a climb, a dive or a crest never bends the channel sideways. Two
// adjacent stations 12 m apart in height over a ~75 m segment is roughly an
// 18% grade — steep enough that a crest throws the hull into the air.
// Flow lines are ordered [entry t, entry side, exit t, exit side]. Sides are
// fractions of the local half-width; zero is the centre of the river.
export const TRACK_DEFS = [
  {
    id: 'redstone',
    name: 'REDSTONE LOOP',
    tag: '流畅的 S 弯与缓坡 —— 适合第一次进峡谷',
    difficulty: 'BALANCED',
    lapSeconds: 54,
    seed: 11,
    flowLines: [ // Learn on centre, then make gentle corrections back to it.
      [0.046, 0, 0.072, 0],
      [0.208, -0.18, 0.241, 0],
      [0.425, 0, 0.457, 0],
      [0.752, 0, 0.796, 0.18],
    ],
    width: { base: 14.6, amps: [3.1, 2.0, 1.4], min: 9.6, max: 21.0 },
    elev: [0, 7, 16.4, 21.1, 11.7, 2.3, -2.3, -6.2, -3.1, 3.9, 13.3, 19.5, 10.1, 1.6, -3.1, -1.6],
    ramps: [
      { t: 0.145, side: 0, width: 6.6, length: 7.4, rise: 1.85 },
      { t: 0.265, side: 0, width: 7.8, length: 13.8, rise: 3.85, mega: true },
      { t: 0.355, side: -0.34, width: 5.4, length: 6.6, rise: 1.6 },
      { t: 0.555, side: 0, width: 8.0, length: 14.6, rise: 4.15, mega: true },
      { t: 0.695, side: 0.34, width: 5.4, length: 6.6, rise: 1.65 },
      { t: 0.83, side: 0, width: 6.6, length: 7.4, rise: 2.05 },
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
    flowLines: [ // Change banks, including the 8.2 m bottleneck before the falls.
      [0.045, 0.32, 0.072, -0.35],
      [0.173, 0.3, 0.211, -0.4],
      [0.512, -0.35, 0.543, 0.46],
      [0.81, 0.34, 0.837, -0.42],
    ],
    width: { base: 12.6, amps: [2.9, 2.4, 1.8], min: 8.2, max: 18.4 },
    elev: [0, 8.6, 18.7, 24.2, 13.3, 0.8, -7, -10.1, -2.3, 5.5, 14.8, 21.8, 15.6, 3.9, -5.5, -7],
    ramps: [
      { t: 0.14, side: 0, width: 5.8, length: 7.2, rise: 1.9 },
      { t: 0.255, side: 0, width: 7.2, length: 13.2, rise: 3.7, mega: true },
      { t: 0.43, side: -0.28, width: 5.0, length: 6.4, rise: 1.7 },
      { t: 0.565, side: 0, width: 7.4, length: 14.0, rise: 4.0, mega: true },
      { t: 0.78, side: 0.3, width: 5.2, length: 6.4, rise: 1.75 },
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
    flowLines: [ // Hold a lane at full throttle on the two long straights.
      [0.045, 0, 0.072, 0],
      [0.178, -0.2, 0.238, -0.2],
      [0.929, 0, 0.987, 0],
    ],
    width: { base: 17.8, amps: [3.8, 2.3, 1.6], min: 11.8, max: 26.0 },
    elev: [0, 10.1, 21.8, 26.5, 18.7, 4.7, -6.2, -11.7, -7, 2.3, 14, 24.2, 28.1, 17.2, 2.3, -7],
    ramps: [
      { t: 0.135, side: 0, width: 7.0, length: 8.0, rise: 2.05 },
      { t: 0.26, side: 0, width: 8.4, length: 14.8, rise: 4.1, mega: true },
      { t: 0.42, side: -0.34, width: 5.8, length: 6.8, rise: 1.75 },
      { t: 0.56, side: 0, width: 8.6, length: 15.2, rise: 4.35, mega: true },
      { t: 0.71, side: 0.32, width: 5.8, length: 6.8, rise: 1.8 },
      { t: 0.855, side: 0, width: 6.8, length: 7.6, rise: 2.1 },
    ],
    points: [
      [201, 41, -3], [130, 196, 1], [-42, 208, 5], [-200, 133, 8],
      [-202, -41, 6], [-126, -190, 2], [40, -196, -2], [183, -122, -5],
    ],
  },
  {
    // The one circuit with its own render path: `style: 'cel'` swaps in the
    // ink-line / flat-paint look described in cel.js. The other four keep the
    // painted-sandstone build, so this circuit can be as stylised as it likes
    // without repainting the reference-matched scenes.
    id: 'inkwell',
    name: 'INKWELL RUSH',
    tag: '赛璐珞墨线赛道 —— 平涂色块、网点阴影与高速集中线',
    difficulty: 'CINEMATIC',
    style: 'cel',
    lapSeconds: 58,
    seed: 71,
    flowLines: [ // Short / long beats, alternating the apex side.
      [0.049, 0, 0.072, 0.27],
      [0.454, 0.24, 0.493, -0.16],
      [0.766, -0.22, 0.792, -0.3],
      [0.952, -0.2, 0.989, 0.26],
    ],
    width: { base: 14.0, amps: [3.0, 2.2, 1.7], min: 9.0, max: 19.6 },
    elev: [0, 8, 17.5, 22.5, 12.5, 1.5, -6.5, -9.5, -3.5, 6, 15, 20.5, 11.5, 2.5, -4.5, -3],
    ramps: [
      { t: 0.14, side: 0, width: 6.2, length: 7.6, rise: 1.95 },
      { t: 0.26, side: 0, width: 8.0, length: 14.2, rise: 3.9, mega: true },
      { t: 0.415, side: -0.32, width: 5.4, length: 6.6, rise: 1.7 },
      { t: 0.56, side: 0, width: 8.2, length: 14.8, rise: 4.2, mega: true },
      { t: 0.735, side: 0.32, width: 5.4, length: 6.6, rise: 1.75 },
      { t: 0.86, side: 0, width: 6.2, length: 7.4, rise: 2.0 },
    ],
    points: [
      [190, 36, 0], [128, 128, 4], [26, 156, 8], [-78, 128, 10], [-152, 62, 6],
      [-166, -40, 0], [-98, -124, -4], [-4, -168, -6], [92, -140, -2], [166, -74, 2],
      [198, -6, 3],
    ],
  },
  {
    id: 'serpent',
    name: 'SERPENT COIL',
    tag: '高差最大、连续弯最多 —— 只有老手能在三圈里不撞',
    difficulty: 'EXPERT',
    lapSeconds: 62,
    seed: 53,
    flowLines: [ // Set up the two waterfall launches and the last kicker.
      [0.202, -0.21, 0.234, 0],
      [0.512, 0.27, 0.539, 0],
      [0.783, -0.26, 0.811, 0],
    ],
    width: { base: 13.6, amps: [3.5, 2.8, 2.0], min: 8.4, max: 20.0 },
    elev: [0, 10.9, 24.2, 29.6, 17.2, 1.6, -10.1, -15.6, -6.2, 7, 18.7, 27.3, 21.1, 6.2, -7, -8.6],
    ramps: [
      { t: 0.14, side: 0, width: 5.6, length: 7.2, rise: 1.95 },
      { t: 0.255, side: 0, width: 7.4, length: 13.6, rise: 3.9, mega: true },
      { t: 0.43, side: 0.28, width: 5.2, length: 6.6, rise: 1.75 },
      { t: 0.56, side: 0, width: 7.6, length: 14.4, rise: 4.2, mega: true },
      { t: 0.72, side: -0.28, width: 5.2, length: 6.6, rise: 1.75 },
      { t: 0.84, side: 0, width: 5.6, length: 7.2, rise: 2.0 },
    ],
    points: [
      [188, 38, -8], [126, 123, 0], [46, 199, 9], [-61, 171, 14], [-165, 127, 11],
      [-185, 16, 3], [-173, -91, -4], [-84, -148, 6], [11, -202, 11], [108, -144, 6],
      [181, -70, -2],
    ],
  },
];


export function trackDefFromUrl() {
  const id = new URLSearchParams(location.search).get('track');
  return TRACK_DEFS.find((d) => d.id === id) || TRACK_DEFS[0];
}

const TWO_PI = Math.PI * 2;

// Periodic Catmull-Rom through `knots`, sampled at u in [0,1). Four control
// points per span, wrapping at the ends, so the profile closes seamlessly and
// its slope is continuous into the next station.
function periodicSpline(knots, u) {
  const n = knots.length;
  const x = ((u % 1) + 1) % 1 * n;
  const i = Math.floor(x);
  const f = x - i;
  const p0 = knots[(i - 1 + n) % n];
  const p1 = knots[i % n];
  const p2 = knots[(i + 1) % n];
  const p3 = knots[(i + 2) % n];
  const f2 = f * f;
  const f3 = f2 * f;
  // Catmull-Rom basis, tension 0.5
  return 0.5 * ((2 * p1)
    + (-p0 + p2) * f
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

export class Track {
  constructor(def = TRACK_DEFS[0]) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.lapSeconds = def.lapSeconds;
    this.widthFn = def.width;
    this.rampDefs = def.ramps || [];
    this.elevKnots = def.elev && def.elev.length ? def.elev : null;
    // Height of the river surface at any t. When a circuit authors an `elev`
    // profile this is a periodic spline over it; otherwise it falls back to the
    // old behaviour of reading the control points' own height, so a circuit
    // without a profile still works.
    if (this.elevKnots) {
      this.elevAt = (t) => periodicSpline(this.elevKnots, t);
    } else {
      const fallback = new THREE.CatmullRomCurve3(
        def.points.map(([x, z, y = 0]) => new THREE.Vector3(x, y, z)), true, 'centripetal', 0.5
      );
      this.elevAt = (t) => fallback.getPointAt(((t % 1) + 1) % 1).y;
    }

    // The plan curve is built FLAT (y = 0): elevation is layered on afterwards
    // by elevAt. Keeping the two apart means a climb or a dive can never bend
    // the channel sideways, and a crest cannot tilt the walls.
    const pts = def.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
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

    const planar = [];
    for (let i = 0; i < this.samples; i++) {
      const t = i / this.samples;
      const p = this.curve.getPointAt(t);
      p.y = this.elevAt(t);
      planar.push(p);
    }
    for (let i = 0; i < this.samples; i++) {
      const t = i / this.samples;
      const p = planar[i];
      const prev = planar[(i - 1 + this.samples) % this.samples];
      const next = planar[(i + 1) % this.samples];
      const tan = new THREE.Vector3(next.x - prev.x, 0, next.z - prev.z).normalize();
      const dy = next.y - prev.y;
      const dh = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
      this.pts.push(p);
      this.tans.push(tan);
      this.tangs3.push(new THREE.Vector3(tan.x, dy / dh, tan.z).normalize());
      this.rights.push(new THREE.Vector3(tan.z, 0, -tan.x));
      this.widths.push(this.widthAt(t));
      this.heights.push(p.y);
      this.slopes.push(dy / dh);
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
    const tt = this.wrapT(t);
    const p = this.curve.getPointAt(tt);
    p.y = this.elevAt(tt);
    return p;
  }

  heightAt(t) {
    return this.elevAt(this.wrapT(t));
  }

  slopeAt(t) {
    return this.slopes[Math.round(this.wrapT(t) * this.samples) % this.samples];
  }

  // Grade a few metres ahead: a crest is where this flattens out from a climb.
  gradeAhead(t, metres = 8) {
    const n = this.samples;
    const i = Math.round(this.wrapT(t) * n) % n;
    const k = Math.max(2, Math.round(metres / (this.totalArc / n)));
    return this.slopes[(i + k) % n];
  }

  // Height gained (positive) or lost (negative) from here to `metres` ahead,
  // read straight off the sampled elevation profile.
  slopeAhead(t, metres = 5) {
    const n = this.samples;
    const i = Math.round(this.wrapT(t) * n) % n;
    const k = Math.max(2, Math.round(metres / (this.totalArc / n)));
    return this.heights[(i + k) % n] - this.heights[i];
  }

  frameAt(t) {
    const tt = this.wrapT(t);
    const p = this.curve.getPointAt(tt);
    p.y = this.elevAt(tt);
    const tan3 = this.curve.getTangentAt(tt);
    const tan = new THREE.Vector3(tan3.x, 0, tan3.z).normalize();
    const right = new THREE.Vector3(tan.z, 0, -tan.x);
    return {
      p,
      tan,
      right,
      height: p.y,
      slope: this.slopeAt(tt),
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
    // The scan centre must be frozen before the loop: this used to write the
    // running winner straight back into `best`, which also shifted the window
    // under itself, so each step searched [winner - w, winner + w] instead of
    // [hint - w, hint + w] and drifted ~5 samples (about 5 m) up the track.
    // The hull then read its surface height from a point metres ahead, and the
    // projection flipped between the drifted index and the true one every few
    // substeps — a 0.3-0.4 m vertical sawtooth that read as constant bouncing.
    const centre = ((hintIndex % n) + n) % n;
    let best = centre;
    let bestD = Infinity;
    for (let k = -windowSize; k <= windowSize; k++) {
      const i = ((centre + k) % n + n) % n;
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
      // same rule as above: refine around a frozen best, not around a moving one
      const coarse = best;
      for (let k = -6; k <= 6; k++) {
        const i = ((coarse + k) % n + n) % n;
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

  // Smooth periodic biome blend around the loop:
  //   0.00-0.25: coral   (Sunlit Coral Canyon)
  //   0.25-0.50: oasis   (Emerald Oasis & Hanging Gardens)
  //   0.50-0.75: crystal (Crystal Waterfall Gorge)
  //   0.75-1.00: sunset  (Golden Sunset Ruins & Stone Arches)
  biomeWeights(t) {
    const u = this.wrapT(t);
    const centers = [0.125, 0.375, 0.625, 0.875];
    const raw = centers.map((c) => {
      const d = Math.abs(this.deltaT(u, c));
      return Math.max(0, Math.cos(Math.min(1, d / 0.22) * Math.PI * 0.5)) ** 2;
    });
    const sum = raw[0] + raw[1] + raw[2] + raw[3] || 1;
    return {
      coral: raw[0] / sum,
      oasis: raw[1] / sum,
      crystal: raw[2] / sum,
      sunset: raw[3] / sum,
    };
  }

  // ---- launch ramps -------------------------------------------------------
  // Each ramp is either a floating timber kicker or a giant waterfall
  // mega-ramp (`mega: true`). `t` is its foot; the deck climbs to `rise` over
  // `length` metres and the boat leaves the lip with the slope of the deck.
  ramps() {
    if (this._ramps) return this._ramps;
    this._ramps = this.rampDefs.map((d) => {
      const f = this.frameAt(d.t);
      const lat = (d.side || 0) * f.halfWidth;
      const width = Math.min(d.width, f.halfWidth * (d.mega ? 1.55 : 1.45));
      return {
        t: d.t,
        lateral: lat,
        width,
        length: d.length,
        rise: d.rise,
        mega: !!d.mega,
        boostKick: d.mega ? 1.38 : 1.0,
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
      const k = along / r.length;
      const exp = r.mega ? 1.42 : 1.35;
      const deck = rampHeight(r, k, lateral);
      const slope = Math.atan((r.rise * exp * Math.pow(Math.max(k, 0.001), exp - 1)) / r.length);
      return { y: r.foot.y + deck, slope, grade: Math.tan(slope), k, ramp: r, mega: r.mega, boostKick: r.boostKick };
    }
    return null;
  }
}

// Local height used by both collision queries and the visible curved deck.
export function rampHeight(r, k, lateral) {
  const edge = 1 - Math.pow(Math.abs(lateral) / (r.width * 0.5), r.mega ? 4 : 3);
  return r.rise * Math.pow(k, r.mega ? 1.42 : 1.35) * edge;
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
