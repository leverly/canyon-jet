import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './track.js';
import { wallProfile } from './world.js';
import { toonMaterial, RAMP_PAINT, RAMP_ROCK, RAMP_SOFT } from './toon.js';

const C = (hex) => new THREE.Color(hex);

function colorizeGeo(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  const col = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ 1. Natural Stone Arches
function buildStoneArches(track, rng) {
  const archTs = [0.19, 0.77, 0.935];
  const geos = [];
  const vineGeos = [];
  const archColors = ['#e88358', '#f2b86e', '#d6684f', '#c97b6d'];

  for (let ai = 0; ai < archTs.length; ai++) {
    const t = archTs[ai];
    const f = track.frameAt(t);
    const span = f.halfWidth + 5.5;
    const crownH = 16.5 + (ai % 2) * 3.0;
    const segs = 13;
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const rotM = new THREE.Matrix4().makeRotationY(yaw);

    for (let i = 0; i < segs; i++) {
      const u0 = i / segs;
      const u1 = (i + 1) / segs;
      const um = (u0 + u1) * 0.5;
      const a0 = u0 * Math.PI;
      const a1 = u1 * Math.PI;
      const am = um * Math.PI;

      const x0 = Math.cos(a0) * span;
      const y0 = Math.sin(a0) * crownH - 2.0;
      const x1 = Math.cos(a1) * span;
      const y1 = Math.sin(a1) * crownH - 2.0;

      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;
      const len = Math.hypot(x1 - x0, y1 - y0) * 1.18;
      const thick = 3.2 + (1 - Math.sin(am)) * 2.8;
      const depth = 4.6 + (1 - Math.sin(am)) * 2.2;

      const g = new THREE.BoxGeometry(len, thick, depth);
      const tilt = Math.atan2(y1 - y0, x1 - x0);
      const m = new THREE.Matrix4();
      m.makeRotationZ(tilt);
      m.premultiply(new THREE.Matrix4().makeTranslation(mx, my, (rng() - 0.5) * 0.8));
      m.premultiply(rotM);
      m.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
      g.applyMatrix4(m);

      const baseC = C(archColors[(i + ai) % archColors.length]);
      baseC.multiplyScalar(0.88 + rng() * 0.2);
      geos.push(colorizeGeo(g, baseC));

      // hanging emerald vines on the upper half of the arch
      if (Math.sin(am) > 0.65 && i % 2 === 0) {
        for (let v = 0; v < 2; v++) {
          const vLen = 2.4 + rng() * 2.8;
          const vg = new THREE.ConeGeometry(0.32, vLen, 5);
          vg.rotateX(Math.PI);
          const vm = new THREE.Matrix4().makeTranslation(
            mx + (rng() - 0.5) * 1.8,
            my - thick * 0.45 - vLen * 0.45,
            (v === 0 ? -1 : 1) * (depth * 0.42)
          );
          vm.premultiply(rotM);
          vm.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
          vg.applyMatrix4(vm);
          vineGeos.push(colorizeGeo(vg, v === 0 ? '#4ec968' : '#7ae06c'));
        }
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'StoneArches';
  if (geos.length) {
    const m = new THREE.Mesh(
      mergeGeometries(geos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_ROCK })
    );
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  if (vineGeos.length) {
    const vm = new THREE.Mesh(
      mergeGeometries(vineGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_SOFT })
    );
    group.add(vm);
  }
  return group;
}

// ------------------------------------------------------------------ 2. Animated Cliff Waterfalls & Rainbow
function buildWaterfalls(track, rng) {
  const group = new THREE.Group();
  group.name = 'Waterfalls';

  const wfMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: C(track.def.style === 'cel' ? '#60e5f2' : '#90bab7') },
      uMid: { value: C(track.def.style === 'cel' ? '#2cb5d6' : '#476f77') },
      uFoam: { value: C('#f7fdff') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTop, uMid, uFoam;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 uv = vUv;
        float scroll = uv.y * 4.5 + uTime * 2.4;
        float streak1 = noise(vec2(uv.x * 7.5, scroll));
        float streak2 = noise(vec2(uv.x * 16.0 + 3.1, scroll * 1.65));
        float foam = smoothstep(0.56, 0.72, streak1 * 0.65 + streak2 * 0.45);
        // frothy crest at top and splash mist at bottom
        float topFoam = smoothstep(0.84, 0.98, uv.y);
        float botFoam = 1.0 - smoothstep(0.0, 0.24, uv.y);
        float edgeFade = smoothstep(0.0, 0.14, uv.x) * (1.0 - smoothstep(0.86, 1.0, uv.x));
        float ribbons = noise(vec2(uv.x * 18.0 + 1.6 * uv.y, uv.y * 1.3));
        edgeFade *= smoothstep(0.24, 0.55, ribbons + botFoam * 0.46);

        vec3 col = mix(uMid, uTop, smoothstep(0.25, 0.85, uv.y));
        float fMask = clamp(foam * 0.85 + topFoam * 0.9 + botFoam * 0.95, 0.0, 1.0);
        col = mix(col, uFoam, smoothstep(0.26, 0.93, fMask) * 0.78 + fMask * 0.17);

        float alpha = edgeFade * (0.76 + fMask * 0.22);
        if (alpha < 0.05) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 d = vUv - 0.5;
        float r = length(d) * 2.0;
        float wave = sin(r * 16.0 - uTime * 5.2) * 0.5 + 0.5;
        float ring = (1.0 - smoothstep(0.35, 0.98, r)) * (0.45 + 0.55 * smoothstep(0.21, 0.79, wave));
        float core = 1.0 - smoothstep(0.1, 0.48, r);
        float a = clamp(ring * 0.65 + core * 0.55, 0.0, 0.92);
        if (a < 0.04) discard;
        gl_FragColor = vec4(0.92, 0.99, 1.0, a);
      }
    `,
  });

  // Place dramatic waterfalls along the crystal gorge and flanking the mega-ramps
  const megaTs = (track.rampDefs || []).filter((r) => r.mega).map((r) => r.t);
  const spots = [
    { t: 0.31, side: -1, w: 6.5, h: 24 },
    { t: 0.50, side: 1, w: 8.0, h: 28 },
    { t: 0.585, side: -1, w: 9.0, h: 31 },
    { t: 0.62, side: 1, w: 7.5, h: 27 },
    { t: 0.67, side: -1, w: 8.2, h: 29 },
    { t: 0.72, side: 1, w: 6.5, h: 25 },
  ];
  for (const mt of megaTs) {
    spots.push({ t: track.wrapT(mt + 0.008), side: -1, w: 5.5, h: 22 });
    spots.push({ t: track.wrapT(mt + 0.008), side: 1, w: 5.5, h: 22 });
  }

  for (const sp of spots) {
    const f = track.frameAt(sp.t);
    const cel = track.def.style === 'cel';
    const bankOff = f.halfWidth + 1.4;
    // Let the head of the fall disappear into its own rock shelf, rather
    // than pouring out of empty sky above a low saddle.
    const shelf = wallProfile(sp.t, sp.side, 5, 1, cel);
    const drop = cel ? sp.h : Math.max(3, shelf.y - 0.6);
    const basePos = f.p.clone().addScaledVector(f.right, sp.side * bankOff);

    // Curved ribbon cascading from cliff ledge down into the river
    const segsY = 12;
    const pos = [];
    const uv = [];
    const idx = [];
    const hw = sp.w * (cel ? 0.5 : 0.32);
    for (let i = 0; i <= segsY; i++) {
      const k = i / segsY; // 0 = bottom, 1 = top
      const y = -0.3 + k * drop;
      // bulges slightly outward toward the river as water arcs off the ledge
      const outward = cel ? Math.sin(k * Math.PI * 0.85) * 1.4 - (1 - k) * 0.8 + k * 2.2
        : 1.45 - 0.65 * k - (shelf.off + 0.8) * Math.pow(k, 6);
      pos.push(-hw, y, outward, hw, y, outward);
      uv.push(0, k, 1, k);
      if (i > 0) {
        const a = (i - 1) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();

    const mesh = new THREE.Mesh(g, wfMat);
    mesh.position.copy(basePos);
    // Face inward toward the river channel
    const inward = f.right.clone().multiplyScalar(-sp.side);
    mesh.rotation.y = Math.atan2(inward.x, inward.z);
    mesh.renderOrder = 2;
    group.add(mesh);

    // Foaming plunge pool splash ring at waterline
    const splash = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2.8, hw * 2.25), ringMat);
    splash.rotation.x = -Math.PI / 2;
    splash.position.copy(basePos).addScaledVector(inward, 1.5);
    splash.position.y = f.p.y + 0.07;
    splash.renderOrder = 2;
    group.add(splash);
  }

  if (track.def.style !== 'cel') return { group, wfMat, ringMat };
  // Luminous 3D Rainbow Arch spanning the Crystal Waterfall Gorge over the second mega-ramp
  const rainbowT = megaTs[1] != null ? track.wrapT(megaTs[1] + 0.012) : 0.57;
  const rf = track.frameAt(rainbowT);
  const rainbowGroup = new THREE.Group();
  rainbowGroup.position.copy(rf.p);
  rainbowGroup.rotation.y = Math.atan2(rf.tan.x, rf.tan.z);
  const bandColors = ['#ff5964', '#ff9f43', '#ffe66d', '#4ce08a', '#3cc8ff', '#6c7bff', '#c77dff'];
  const baseR = rf.halfWidth + 5.5;
  bandColors.forEach((hex, bi) => {
    const r = baseR + bi * 0.55;
    const rg = new THREE.TorusGeometry(r, 0.28, 6, 36, Math.PI);
    const rm = new THREE.MeshBasicMaterial({
      color: C(hex),
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const arc = new THREE.Mesh(rg, rm);
    arc.position.y = 3.2;
    arc.renderOrder = 3;
    rainbowGroup.add(arc);
  });
  group.add(rainbowGroup);

  return { group, wfMat, ringMat };
}

// ------------------------------------------------------------------ 3. Suspension Bridges & Festive Bunting
function buildBridgesAndBunting(track, rng) {
  const group = new THREE.Group();
  group.name = 'BridgesAndBunting';

  const plankGeos = [];
  const ropeGeos = [];
  const flagGeos = [];

  const bridgeTs = [0.33, 0.64, 0.86];
  const flagColors = ['#ff5a5f', '#ffd166', '#2ec4b6', '#ff85c0', '#fff3d6', '#56cfe1'];

  for (const t of bridgeTs) {
    const f = track.frameAt(t);
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const rotM = new THREE.Matrix4().makeRotationY(yaw);
    const span = f.halfWidth + 6.5;
    const baseH = 19.5;
    const planks = 18;

    for (let i = 0; i <= planks; i++) {
      const u = i / planks;
      const x = (u - 0.5) * span * 2;
      const sag = -Math.sin(u * Math.PI) * 2.4;
      const y = baseH + sag;
      const g = new THREE.BoxGeometry((span * 2) / planks * 0.72, 0.24, 2.2);
      const m = new THREE.Matrix4().makeTranslation(x, y, 0);
      m.premultiply(rotM);
      m.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
      g.applyMatrix4(m);
      plankGeos.push(colorizeGeo(g, i % 2 ? '#9c6639' : '#b87d4b'));

      // bridge handrail ropes
      if (i < planks) {
        const u2 = (i + 1) / planks;
        const x2 = (u2 - 0.5) * span * 2;
        const y2 = baseH - Math.sin(u2 * Math.PI) * 2.4;
        for (const zSide of [-1.05, 1.05]) {
          const segLen = Math.hypot(x2 - x, y2 - y);
          const rg = new THREE.BoxGeometry(segLen, 0.14, 0.14);
          const rm = new THREE.Matrix4().makeRotationZ(Math.atan2(y2 - y, x2 - x));
          rm.premultiply(new THREE.Matrix4().makeTranslation((x + x2) * 0.5, (y + y2) * 0.5 + 1.2, zSide));
          rm.premultiply(rotM);
          rm.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
          rg.applyMatrix4(rm);
          ropeGeos.push(colorizeGeo(rg, '#e8cfa6'));
        }
      }
    }
    // End tower posts
    for (const side of [-1, 1]) {
      for (const zSide of [-1.1, 1.1]) {
        const pg = new THREE.CylinderGeometry(0.24, 0.28, 4.2, 6);
        const pm = new THREE.Matrix4().makeTranslation(side * span, baseH + 1.2, zSide);
        pm.premultiply(rotM);
        pm.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
        pg.applyMatrix4(pm);
        plankGeos.push(colorizeGeo(pg, '#5c3c24'));
      }
    }
  }

  // Festive colorful bunting pennant cables across Start/Coral & Oasis sections
  const buntingTs = [0.045, 0.08, 0.16, 0.39, 0.45, 0.89];
  for (let bi = 0; bi < buntingTs.length; bi++) {
    const t = buntingTs[bi];
    const f = track.frameAt(t);
    const yaw = Math.atan2(f.tan.x, f.tan.z) + (bi % 2 === 0 ? 0.18 : -0.18);
    const rotM = new THREE.Matrix4().makeRotationY(yaw);
    const span = f.halfWidth + 4.2;
    const h = 11.5 + (bi % 3) * 2.2;
    const flags = 13;

    for (let i = 0; i < flags; i++) {
      const u = (i + 0.5) / flags;
      const x = (u - 0.5) * span * 2;
      const y = h - Math.sin(u * Math.PI) * 1.9;
      const fg = new THREE.ConeGeometry(0.46, 1.05, 3);
      fg.rotateX(Math.PI);
      const fm = new THREE.Matrix4().makeTranslation(x, y - 0.5, 0);
      fm.premultiply(rotM);
      fm.premultiply(new THREE.Matrix4().makeTranslation(f.p.x, f.p.y, f.p.z));
      fg.applyMatrix4(fm);
      flagGeos.push(colorizeGeo(fg, flagColors[(i + bi) % flagColors.length]));
    }
  }

  if (plankGeos.length) {
    const m = new THREE.Mesh(
      mergeGeometries(plankGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_SOFT })
    );
    m.castShadow = true;
    group.add(m);
  }
  if (ropeGeos.length) {
    group.add(new THREE.Mesh(
      mergeGeometries(ropeGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_SOFT })
    ));
  }
  if (flagGeos.length) {
    group.add(new THREE.Mesh(
      mergeGeometries(flagGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_PAINT })
    ));
  }
  return group;
}

// ------------------------------------------------------------------ 4. Glowing Crystal Clusters
function buildCrystals(track, rng) {
  const group = new THREE.Group();
  group.name = 'Crystals';
  const geos = [];
  const palette = track.def.style === 'cel' ? ['#48e5ff', '#7bf1a8', '#c77dff', '#56cfe1', '#ff79c6']
    : ['#a8bbb9', '#7a9b8a', '#c19b87', '#669295', '#bb8a80'];

  // Concentrated in Crystal Waterfall Gorge (0.48 - 0.76) plus a few accents near mega-ramps
  for (let i = 0; i < 26; i++) {
    const t = i < 20 ? (0.48 + (i / 20) * 0.28) : (0.24 + (i - 20) * 0.012);
    const side = i % 2 === 0 ? -1 : 1;
    const f = track.frameAt(t);
    const onLedge = i % 3 === 0;
    const off = f.halfWidth + (onLedge ? 2.6 : 1.0) + rng() * 1.4;
    const baseY = f.p.y + (onLedge ? 4.5 + rng() * 5.0 : 0.35);
    const basePos = f.p.clone().addScaledVector(f.right, side * off).setY(baseY);
    const colHex = palette[i % palette.length];

    // 3-4 faceted crystal spikes per cluster
    const spikes = 3 + (i % 2);
    for (let s = 0; s < spikes; s++) {
      const h = (1.6 + rng() * 2.6) * (track.def.style === 'cel' ? 1 : 0.55);
      const r = 0.26 + rng() * 0.34;
      const g = new THREE.ConeGeometry(r, h, 5);
      g.translate(0, h * 0.5, 0);
      const m = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler((rng() - 0.5) * 0.7, rng() * Math.PI * 2, (rng() - 0.5) * 0.7));
      m.premultiply(new THREE.Matrix4().makeTranslation(
        basePos.x + (rng() - 0.5) * 0.9,
        basePos.y - 0.2,
        basePos.z + (rng() - 0.5) * 0.9
      ));
      g.applyMatrix4(m);
      geos.push(colorizeGeo(g, colHex));
    }
  }

  const mat = toonMaterial({
    vertexColors: true,
    flatShading: true,
    ramp: RAMP_PAINT,
    emissive: C('#38b6ff'),
    emissiveIntensity: track.def.style === 'cel' ? 0.28 : 0.0,
  });
  if (geos.length) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = false;
    group.add(mesh);
  }
  return { group, mat };
}

// ------------------------------------------------------------------ 5. Stylized 3D Ledge Trees & Blossom Trees
function buildStylizedTrees(track, rng) {
  const group = new THREE.Group();
  group.name = 'StylizedTrees';
  const trunkGeos = [];
  const foliageGeos = [];

  // Build one pine prototype and one puff/blossom tree prototype
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / (2 * track.widths.length);

  for (let i = 0; i < 88; i++) {
    const t = 0.02 + rng() * 0.96;
    const b = track.biomeWeights(t);
    const side = rng() < 0.5 ? -1 : 1;
    const f = track.frameAt(t);
    const narrowK = THREE.MathUtils.clamp(avgHalf / Math.max(4, f.halfWidth), 0.8, 1.6);

    // Place on upper cliff ledges (row 3 or row 5) and oasis banks
    const rowIdx = rng() < 0.55 ? 3 : 5;
    const wp = wallProfile(t, side, rowIdx, narrowK, track.def.style === 'cel');
    const off = f.halfWidth + wp.off + 0.6 + rng() * 1.4;
    const y = f.p.y + wp.y - 0.4;
    const pos = f.p.clone().addScaledVector(f.right, side * off).setY(y);
    const sc = (0.85 + rng() * 0.85) * (track.def.style === 'cel' ? 1 : 0.62);

    // Trunk
    const tr = new THREE.CylinderGeometry(0.18 * sc, 0.30 * sc, 2.4 * sc, 6);
    tr.translate(pos.x, pos.y + 1.1 * sc, pos.z);
    trunkGeos.push(colorizeGeo(tr, '#7a4f32'));

    // Choose tree style and color from biome
    const isBlossom = (b.oasis > 0.35 && rng() < 0.48) || (b.sunset > 0.4 && rng() < 0.38);
    if (isBlossom) {
      const col = b.sunset > 0.45
        ? (rng() < 0.5 ? '#ff9f43' : '#ffcf56')
        : (rng() < 0.55 ? '#ff7eb6' : '#c77dff');
      const puffs = [
        [0, 2.8, 0, 1.45],
        [-0.75, 2.35, 0.4, 1.05],
        [0.75, 2.4, -0.35, 1.1],
        [0.1, 3.55, 0.1, 0.95],
      ];
      for (const [ox, oy, oz, rad] of puffs) {
        const pg = new THREE.IcosahedronGeometry(rad * sc, 1);
        pg.translate(pos.x + ox * sc, pos.y + oy * sc, pos.z + oz * sc);
        foliageGeos.push(colorizeGeo(pg, col));
      }
    } else {
      // Multi-tiered Pixar stylized pine / cypress
      const col = b.crystal > 0.45 ? '#466149' : (rng() < 0.5 ? '#64722e' : '#81983e');
      for (let tier = 0; tier < 3; tier++) {
        const rad = (1.55 - tier * 0.35) * sc;
        const h = (2.1 - tier * 0.2) * sc;
        const cg = new THREE.ConeGeometry(rad, h, 7);
        cg.translate(pos.x, pos.y + (2.3 + tier * 1.15) * sc, pos.z);
        foliageGeos.push(colorizeGeo(cg, col));
      }
    }
  }

  if (trunkGeos.length) {
    const tm = new THREE.Mesh(
      mergeGeometries(trunkGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_SOFT })
    );
    group.add(tm);
  }
  if (foliageGeos.length) {
    const fm = new THREE.Mesh(
      mergeGeometries(foliageGeos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_SOFT })
    );
    fm.castShadow = true;
    group.add(fm);
  }
  return group;
}

// ------------------------------------------------------------------ 6. Docks, Viewing Decks & Colorful Umbrellas
function buildDocksAndUmbrellas(track, rng) {
  const group = new THREE.Group();
  group.name = 'Docks';
  const geos = [];
  const dockTs = [0.025, 0.06, 0.37, 0.88];
  const umbPalette = ['#ff595e', '#ffca3a', '#1982c4', '#ff7eb6', '#2ec4b6'];

  for (let i = 0; i < dockTs.length; i++) {
    const t = dockTs[i];
    const side = i % 2 === 0 ? 1 : -1;
    const f = track.frameAt(t);
    const yaw = Math.atan2(f.tan.x, f.tan.z);
    const rotM = new THREE.Matrix4().makeRotationY(yaw);
    const base = f.p.clone().addScaledVector(f.right, side * (f.halfWidth + 1.35));

    // Timber platform
    const deck = new THREE.BoxGeometry(3.2, 0.35, 8.0);
    const dm = new THREE.Matrix4().makeTranslation(0, 0.65, 0);
    dm.premultiply(rotM);
    dm.premultiply(new THREE.Matrix4().makeTranslation(base.x, base.y, base.z));
    deck.applyMatrix4(dm);
    geos.push(colorizeGeo(deck, '#b87c4b'));

    // 4 pilings
    for (const px of [-1.2, 1.2]) {
      for (const pz of [-3.4, 3.4]) {
        const pile = new THREE.CylinderGeometry(0.16, 0.18, 2.6, 6);
        const pm = new THREE.Matrix4().makeTranslation(px, -0.2, pz);
        pm.premultiply(rotM);
        pm.premultiply(new THREE.Matrix4().makeTranslation(base.x, base.y, base.z));
        pile.applyMatrix4(pm);
        geos.push(colorizeGeo(pile, '#5a3a22'));
      }
    }

    // Two colorful sun umbrellas per dock
    for (let u = 0; u < 2; u++) {
      const uz = u === 0 ? -2.0 : 2.0;
      const pole = new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6);
      const pm = new THREE.Matrix4().makeTranslation(side * 0.4, 1.9, uz);
      pm.premultiply(rotM);
      pm.premultiply(new THREE.Matrix4().makeTranslation(base.x, base.y, base.z));
      pole.applyMatrix4(pm);
      geos.push(colorizeGeo(pole, '#f4ebd9'));

      const cap = new THREE.ConeGeometry(1.55, 0.65, 8);
      const cm = new THREE.Matrix4().makeTranslation(side * 0.4, 3.2, uz);
      cm.premultiply(rotM);
      cm.premultiply(new THREE.Matrix4().makeTranslation(base.x, base.y, base.z));
      cap.applyMatrix4(cm);
      geos.push(colorizeGeo(cap, umbPalette[(i * 2 + u) % umbPalette.length]));
    }
  }

  if (geos.length) {
    const mesh = new THREE.Mesh(
      mergeGeometries(geos, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_PAINT })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

// ------------------------------------------------------------------ 7. Floating Colorful Hot-Air Balloons
function buildHotAirBalloons(track, rng) {
  const group = new THREE.Group();
  group.name = 'HotAirBalloons';
  const balloons = [];
  const schemes = [
    ['#ff595e', '#ffca3a'],
    ['#2ec4b6', '#fdf7e8'],
    ['#8338ec', '#ff7eb6'],
    ['#ff9f1c', '#3a86ff'],
    ['#52b788', '#ffd166'],
    ['#e63946', '#f1faee'],
    ['#4cc9f0', '#f72585'],
  ];

  for (let i = 0; i < 7; i++) {
    const t = (i / 7 + 0.06) % 1;
    const f = track.frameAt(t);
    const side = i % 2 === 0 ? -1 : 1;
    const dist = f.halfWidth + 28 + rng() * 38;
    const basePos = f.p.clone().addScaledVector(f.right, side * dist);
    basePos.y = f.p.y + 42 + rng() * 24;

    const bGroup = new THREE.Group();
    bGroup.position.copy(basePos);

    const [c1, c2] = schemes[i % schemes.length];
    const parts = [];
    // Balloon envelope built from stacked tapered rings with alternating bright stripes
    const envGeo = new THREE.SphereGeometry(5.8, 12, 8);
    const pos = envGeo.attributes.position;
    const colArr = new Float32Array(pos.count * 3);
    const colA = C(c1);
    const colB = C(c2);
    for (let k = 0; k < pos.count; k++) {
      let x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      // teardrop taper at bottom
      if (y < 0) {
        const taper = 1 + (y / 5.8) * 0.45;
        x *= taper;
        z *= taper;
        y *= 1.25;
      }
      pos.setXYZ(k, x, y, z);
      const ang = Math.atan2(z, x);
      const stripe = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 8) % 2;
      const cc = stripe === 0 ? colA : colB;
      colArr[k * 3] = cc.r;
      colArr[k * 3 + 1] = cc.g;
      colArr[k * 3 + 2] = cc.b;
    }
    envGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    envGeo.computeVertexNormals();
    parts.push(envGeo.toNonIndexed());

    // Wicker basket
    const basket = new THREE.BoxGeometry(2.0, 1.6, 2.0);
    basket.translate(0, -9.2, 0);
    parts.push(colorizeGeo(basket, '#b07a45'));

    // Burner rim
    const rim = new THREE.CylinderGeometry(1.5, 1.1, 0.8, 8);
    rim.translate(0, -7.2, 0);
    parts.push(colorizeGeo(rim, '#2b3340'));

    const cleanParts = parts.map((p) => {
      p.deleteAttribute('uv');
      return p;
    });
    const mesh = new THREE.Mesh(
      mergeGeometries(cleanParts, false),
      toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_PAINT })
    );
    bGroup.add(mesh);
    group.add(bGroup);
    balloons.push({
      mesh: bGroup,
      baseY: basePos.y,
      phase: rng() * Math.PI * 2,
      bobAmp: 2.2 + rng() * 1.8,
      spin: (rng() - 0.5) * 0.14,
    });
  }

  return { group, balloons };
}

// ------------------------------------------------------------------ 8. Soaring Canyon Birds
function buildBirds(track, rng) {
  const group = new THREE.Group();
  group.name = 'CanyonBirds';
  const birds = [];
  const bodyMat = toonMaterial({ color: C('#fdf7e8'), flatShading: true, ramp: RAMP_PAINT });
  const wingMat = toonMaterial({ color: C('#2b3a4a'), flatShading: true, ramp: RAMP_PAINT });

  const bodyGeo = new THREE.ConeGeometry(0.24, 1.25, 5);
  bodyGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BoxGeometry(1.45, 0.08, 0.48);
  wingGeo.translate(0.72, 0, 0);

  for (let i = 0; i < 12; i++) {
    const t = (i / 12 + rng() * 0.05) % 1;
    const f = track.frameAt(t);
    const bg = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const wingL = new THREE.Mesh(wingGeo, wingMat);
    const wingR = new THREE.Mesh(wingGeo, wingMat);
    wingR.scale.x = -1;
    bg.add(body, wingL, wingR);
    group.add(bg);
    birds.push({
      group: bg,
      wingL,
      wingR,
      center: f.p.clone(),
      radius: 16 + rng() * 20,
      height: f.p.y + 20 + rng() * 16,
      speed: (0.28 + rng() * 0.2) * (i % 2 ? 1 : -1),
      phase: rng() * Math.PI * 2,
      flapSpeed: 4.5 + rng() * 2.5,
    });
  }
  return { group, birds };
}

// ------------------------------------------------------------------ public entry
export function createEnvProps(scene, track) {
  const rng = mulberry32(track.def.seed * 317 + 41);
  const root = new THREE.Group();
  root.name = 'EnvProps';

  const arches = buildStoneArches(track, rng);
  const waterfalls = buildWaterfalls(track, rng);
  const bridges = buildBridgesAndBunting(track, rng);
  const crystals = buildCrystals(track, rng);
  const trees = buildStylizedTrees(track, rng);
  const docks = buildDocksAndUmbrellas(track, rng);
  const balloons = buildHotAirBalloons(track, rng);
  const birds = buildBirds(track, rng);

  root.add(
    arches,
    waterfalls.group,
    bridges,
    crystals.group,
    trees,
    docks,
    balloons.group,
    birds.group
  );
  scene.add(root);

  return {
    root,
    crystalMat: crystals.mat,
    update(time) {
      waterfalls.wfMat.uniforms.uTime.value = time;
      waterfalls.ringMat.uniforms.uTime.value = time;
      for (const b of balloons.balloons) {
        b.mesh.position.y = b.baseY + Math.sin(time * 0.45 + b.phase) * b.bobAmp;
        b.mesh.rotation.y += b.spin * 0.016;
      }
      for (const bd of birds.birds) {
        const ang = time * bd.speed + bd.phase;
        const x = bd.center.x + Math.cos(ang) * bd.radius;
        const z = bd.center.z + Math.sin(ang) * bd.radius;
        const y = bd.height + Math.sin(time * 0.9 + bd.phase) * 1.6;
        bd.group.position.set(x, y, z);
        bd.group.rotation.y = -ang + (bd.speed > 0 ? 0 : Math.PI);
        const flap = Math.sin(time * bd.flapSpeed + bd.phase) * 0.45;
        bd.wingL.rotation.z = flap;
        bd.wingR.rotation.z = -flap;
      }
    },
    setNight(on) {
      if (crystals.mat) crystals.mat.emissiveIntensity = on ? 0.46 : track.def.style === 'cel' ? 0.28 : 0;
    },
  };
}
