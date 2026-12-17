import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, rampHeight } from './track.js';
import { createShore } from './shore.js';
import { USE_SHADOWS, USE_ROCK_DETAIL } from './quality.js';
import { toonMaterial, RAMP_ROCK, RAMP_SOFT } from './toon.js';

export const PALETTE = {
  skyZenith: '#2a6bcc',
  skyHorizon: '#8ecdf0',
  // Cartoon sandstone with a wider hue spread: pale sunlit cream, warm ochre,
  // terracotta and a rose-grey face, so the cliff reads as layered colour
  // instead of one maroon mass. Albedo still stops short of white so a
  // sun-facing slab cannot clip.
  rockLit: '#f0b47c',
  rockSunlit: '#f6c68e',
  rockOchre: '#dfa75f',
  rockRed: '#c8664a',
  rockRose: '#bb7360',
  rockMid: '#bb6146',
  rockShadow: '#7d4433',
  rockWet: '#59382c',
  waterShallow: '#93dccb',
  waterMid: '#41a3a6',
  waterDeep: '#266b90',
  foam: '#f6f7f2',
  boatOrange: '#e0602c',
  navy: '#1d3557',
  cream: '#f7eedc',
  foliage: '#5f9138',
  foliageDark: '#2f5c2a',
  flower: '#e277ac',
  hudPanel: '#0e3b3f',
  hudAccent: '#8fe0d0',
};

const C = (hex) => new THREE.Color(hex);

// ------------------------------------------------------------------ sky
export function createSky(scene) {
  const geo = new THREE.SphereGeometry(820, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: C(PALETTE.skyZenith) },
      uHorizon: { value: C(PALETTE.skyHorizon) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, -0.42).normalize() },
      uSunColor: { value: C('#ffe9c4') },
      uCloud: { value: C('#fff8ea') },
      uTime: { value: 0 },
      uCloudiness: { value: 1.0 },
      uNight: { value: 0 },
      uSunPower: { value: 2.4 },
      uGlow: { value: 0.14 },
      uStars: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uCloud;
      uniform float uTime, uCloudiness, uNight, uSunPower, uGlow, uStars;
      varying vec3 vDir;

      float hash(vec2 p) {
        vec2 q = fract(p * vec2(123.34, 456.21));
        q += dot(q, q + 45.32);
        return fract(q.x * q.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                   mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = p * 2.03 + 17.0;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        float skyFade = 0.76 * smoothstep(0.035, 0.395, h);
        vec3 col = mix(uHorizon, uZenith, mix(skyFade, pow(h, 0.62), uNight));

        float sun = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sun, 900.0) * uSunPower;
        col += uSunColor * pow(sun, 26.0) * uGlow;

        vec2 uv = d.xz / (max(d.y, 0.0) + 0.16) * 0.85;
        uv += vec2(uTime * 0.0035, uTime * 0.0018);
        float base = fbm(uv * 1.25);
        float detail = fbm(uv * 4.2 + 7.0);
        // Broken, sunlit cloud shelves leave a clear band of blue overhead.
        float density = smoothstep(0.565, 0.67, base * 0.80 + detail * 0.27) * uCloudiness;
        density *= smoothstep(0.015, 0.075, d.y) * (1.0 - smoothstep(0.16, 0.36, d.y));
        vec2 toSun = normalize(uSunDir.xz + vec2(0.001)) * 0.14;
        float lit = smoothstep(0.38, 0.86, fbm((uv + toSun) * 1.25));
        vec3 cloudCol = mix(uCloud * (0.38 + 0.22 * (1.0 - uNight)), uCloud * 1.06, lit);
        col = mix(col, cloudCol * (1.0 + 0.64 * (1.0 - uNight)), min(density, 1.0));

        float starH = hash(floor(d.xz / (abs(d.y) + 0.35) * 240.0));
        float stars = smoothstep(0.997, 1.0, starH) * smoothstep(0.02, 0.2, d.y) * uStars;
        col += vec3(0.85, 0.92, 1.0) * stars * 1.6;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  if (new URLSearchParams(location.search).get('sky') === 'basic') {
    sky.material = new THREE.MeshBasicMaterial({ color: 0x6fb0dd, side: THREE.BackSide, fog: false });
  }
  scene.add(sky);
  return sky;
}

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);
  const blobs = [
    [70, 78, 44], [108, 62, 52], [150, 72, 46], [186, 80, 34],
    [92, 92, 38], [138, 94, 40], [118, 84, 56],
  ];
  for (const [x, y, r] of blobs) {
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, 'rgba(255,252,244,0.98)');
    g.addColorStop(0.55, 'rgba(250,246,236,0.82)');
    g.addColorStop(1, 'rgba(246,240,228,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createClouds(scene) {
  const tex = cloudTexture();
  const rng = mulberry32(21);
  const group = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: C(PALETTE.cream),
      transparent: true,
      depthWrite: false,
      opacity: 0.86,
      fog: false,
    });
    const s = new THREE.Sprite(mat);
    const ang = -0.9 + i * 0.23 + rng() * 0.1;
    const dist = 420 + rng() * 240;
    s.position.set(Math.sin(ang) * dist, 105 + rng() * 95, 420 + Math.cos(ang) * dist);
    const sc = 120 + rng() * 120;
    s.scale.set(sc, sc * 0.46, 1);
    group.add(s);
  }
  scene.add(group);
  return group;
}

// ------------------------------------------------------------------ water
// Wall construction precedes the water mesh. Keep the two measured toe
// profiles per track so the foam follows individual buttresses in a turn.
const shorelines = new WeakMap();

// One periodic slope field in river space. RG stores analytic height derivatives,
// B the crest height and A elongated turbulence for broken threads of foam.
// Mip filtering removes sub-pixel waves instead of letting them flash at speed.
function rippleTexture() {
  const size = 128;
  const data = new Uint8ClampedArray(size * size * 4);
  const rng = mulberry32(741);
  const waves = Array.from({ length: 18 }, () => {
    const x = Math.round(rng() * 22 - 11);
    const y = 5 + Math.floor(rng() * 20);
    return { x, y, inv: 1 / Math.hypot(x, y), phase: rng() * Math.PI * 2 };
  });
  for (let j = 0, i = 0; j < size; j++) {
    for (let k = 0; k < size; k++) {
      let dx = 0, dy = 0, height = 0, eddy = 0;
      for (const w of waves) {
        const phase = (k * w.x + j * w.y) * (2 * Math.PI / size) + w.phase;
        const slope = Math.cos(phase) * w.inv;
        dx += slope * w.x;
        dy += slope * w.y;
        height += Math.sin(phase);
        eddy += Math.sin((k * w.y + j * Math.round(w.x * 0.35)) * (2 * Math.PI / size) + w.phase);
      }
      data[i++] = 128 + dx * 24;
      data[i++] = 128 + dy * 16;
      data[i++] = 128 + height * 15;
      data[i++] = 128 + eddy * 17;
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createWater(track, whitewater) {
  const isCel = track.def.style === 'cel';
  const channel = [];
  const banks = shorelines.get(track);
  const bankOffsets = [];
  const step = 2;
  const stations = Math.floor(track.samples / step);
  const pos = [];
  const uv = [];
  const narrow = [];
  const biomeTint = [];
  const idx = [];
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length / 2;
  const W_CORAL = new THREE.Color('#ffffff');
  const W_OASIS = new THREE.Color('#8ff5c6');
  const W_CRYSTAL = new THREE.Color('#86d8ff');
  const W_SUNSET = new THREE.Color('#c7f2e0');
  for (let i = 0; i <= stations; i++) {
    const s = i === stations ? 0 : i * step;
    const t = s / track.samples;
    const c = track.pts[s];
    const r = track.rights[s];
    const half = track.halfWidthAt(t);
    const bankL = banks ? banks[-1][s] : half + 0.9;
    const bankR = banks ? banks[1][s] : half + 0.9;
    // Extend slightly under each face to hide gaps between stations.
    const hw = isCel ? half + 0.9 : Math.max(bankL, bankR) + 1.3;
    if (!isCel) {
      const offset = (bankR - bankL) * 0.5;
      bankOffsets.push(offset, offset);
      for (const sign of [-1, 1]) channel.push(r.x, r.z, track.slopes[s], sign * hw);
    }
    const y = c.y - 0.1;
    const l = c.clone().addScaledVector(r, -hw);
    const rr = c.clone().addScaledVector(r, hw);
    pos.push(l.x, y, l.z, rr.x, y, rr.z);
    const along = i === stations ? track.totalArc : track.arc[s];
    if (isCel) uv.push(0, along / 34, 1, along / 34);
    else {
      // An integer number of repeat periods closes the current across the lap seam.
      const flow = along / track.totalArc * Math.round(track.totalArc / 16);
      const bankHalf = (bankL + bankR) * 0.5;
      uv.push(bankHalf, flow, bankHalf, flow);
    }
    const n = isCel ? THREE.MathUtils.clamp((avgHalf - hw) / (avgHalf * 0.34), 0, 1)
      : THREE.MathUtils.smoothstep(1 - half / avgHalf, 0.07, 0.34);
    narrow.push(n, n);
    const bw = track.biomeWeights(t);
    const br = W_CORAL.r * bw.coral + W_OASIS.r * bw.oasis + W_CRYSTAL.r * bw.crystal + W_SUNSET.r * bw.sunset;
    const bg = W_CORAL.g * bw.coral + W_OASIS.g * bw.oasis + W_CRYSTAL.g * bw.crystal + W_SUNSET.g * bw.sunset;
    const bb = W_CORAL.b * bw.coral + W_OASIS.b * bw.oasis + W_CRYSTAL.b * bw.crystal + W_SUNSET.b * bw.sunset;
    biomeTint.push(br, bg, bb, br, bg, bb);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (!isCel) {
    geo.setAttribute('aChannel', new THREE.Float32BufferAttribute(channel, 4));
    geo.setAttribute('aBankOffset', new THREE.Float32BufferAttribute(bankOffsets, 1));
  }
  geo.setAttribute('aNarrow', new THREE.Float32BufferAttribute(narrow, 1));
  geo.setAttribute('aBiomeTint', new THREE.Float32BufferAttribute(biomeTint, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const flatWater = new THREE.DataTexture(new Uint8Array([70, 140, 150, 255]), 1, 1);
  flatWater.needsUpdate = true;
  const noFoam = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  noFoam.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: isCel ? { CEL_WATER: 1 } : USE_SHADOWS ? { FINE_RIPPLES: 1 } : {},
    lights: !isCel && USE_SHADOWS,
    uniforms: {
      ...(!isCel && USE_SHADOWS ? THREE.UniformsUtils.clone(THREE.UniformsLib.lights) : {}),
      uTime: { value: 0 },
      uRipples: { value: isCel ? null : rippleTexture() },
      // Slow rollers close at the same lap seam as the short wave field.
      uRollScale: { value: Math.round(track.totalArc / 52) / Math.round(track.totalArc / 16) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, -0.42).normalize() },
      uSunLight: { value: C('#ffe9c6') },
      uShallow: { value: C(PALETTE.waterShallow) },
      uMid: { value: C(PALETTE.waterMid) },
      uDeep: { value: C(PALETTE.waterDeep) },
      uFoam: { value: C(PALETTE.foam) },
      uBoat: { value: new THREE.Vector2(0, 0) },
      uBoatDir: { value: new THREE.Vector2(0, 1) },
      uWake: { value: 0 },
      uBrush: { value: whitewater ?? flatWater },
      uFogColor: { value: C('#a9d3e8') },
      uEnv: { value: null },
      uWaterTex: { value: flatWater },
      uFoamTex: { value: noFoam },
      uPaintMix: { value: 0.0 },
      uPaintTint: { value: C('#ffffff') },
      uReflectTint: { value: C('#ffffff') },
      uRain: { value: 0 },
      uFogNear: { value: 130 },
      uFogFar: { value: 560 },
      uRapids: { value: 0.55 },
    },
    vertexShader: /* glsl */ `
      #ifdef FINE_RIPPLES
        #include <common>
        #include <shadowmap_pars_vertex>
      #endif
      #ifndef CEL_WATER
        attribute vec4 aChannel;
        attribute float aBankOffset;
        varying vec4 vChannel;
        varying float vBankOffset;
      #endif
      attribute float aNarrow;
      attribute vec3 aBiomeTint;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vFogDepth;
      varying float vNarrow;
      varying vec3 vBiomeTint;
      void main() {
        vUv = uv;
        #ifndef CEL_WATER
          vChannel = aChannel;
          vBankOffset = aBankOffset;
        #endif
        vNarrow = aNarrow;
        vBiomeTint = aBiomeTint;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        #ifdef FINE_RIPPLES
          vec3 transformedNormal = normalMatrix * vec3(0.0, 1.0, 0.0);
          #include <shadowmap_vertex>
        #endif
        vWorld = worldPosition.xyz;
        vec4 mv = viewMatrix * worldPosition;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      #ifdef FINE_RIPPLES
        #include <common>
        #include <packing>
        #include <shadowmap_pars_fragment>
        uniform bool receiveShadow;
        #include <shadowmask_pars_fragment>
      #endif
      #ifndef CEL_WATER
        varying vec4 vChannel;
        varying float vBankOffset;
        uniform sampler2D uRipples;
        uniform float uRollScale;
        uniform vec3 uSunDir, uSunLight;
      #endif
      uniform float uTime, uWake, uRain, uRapids;
      uniform vec3 uShallow, uMid, uDeep, uFoam;
      uniform vec2 uBoat, uBoatDir;
      uniform vec3 uFogColor, uReflectTint;
      uniform float uFogNear, uFogFar;
      uniform samplerCube uEnv;
      uniform sampler2D uWaterTex, uFoamTex, uBrush;
      uniform float uPaintMix;
      uniform vec3 uPaintTint;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vFogDepth;
      varying float vNarrow;
      varying vec3 vBiomeTint;

      float hash(vec2 p) {
        vec2 q = fract(p * vec2(123.34, 456.21));
        q += dot(q, q + 45.32);
        return fract(q.x * q.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x),
                   mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }

      void main() {
        vec3 V = normalize(cameraPosition - vWorld);
        #ifdef CEL_WATER
        float across = abs(vUv.x - 0.5) * 2.0;

        // Cartoon water: three flat tones (deep / mid / shallow) chosen by a
        // stepped depth ramp instead of a smooth gradient. The previous
        // smoothstep blend plus Fresnel was the last PBR-looking surface in a
        // scene where every other material is cel-shaded, and it read as a
        // glossy printed sheet next to the flat rock.
        // Cartoon water is painted in patches, not in lanes: the mid tone is
        // the base, large drifting blobs of deep water sit inside it, and a
        // washed-out shelf runs along each bank. A concentric depth ramp would
        // put a straight dark stripe down the middle of the river.
        float warp = (noise(vec2(vUv.y * 2.6, 3.7)) - 0.5) * 0.10;
        // One big slow field for the patches, one small fast field to break up
        // their edges so they read as painted shapes rather than a texture.
        float blobField = noise(vWorld.xz * 0.16 + vec2(uTime * 0.04, -uTime * 0.03))
                        + noise(vWorld.xz * 0.52 + vec2(-uTime * 0.03, uTime * 0.02)) * 0.34;
        float deepMask = smoothstep(0.80, 0.84, blobField) * smoothstep(0.16, 0.22, across);
        float shelf = smoothstep(0.90, 0.94, across + warp);
        vec3 col = uMid;
        col = mix(col, uDeep, deepMask);
        col = mix(col, uShallow, shelf * 0.58);
        col *= mix(vec3(1.0), vBiomeTint, 0.42);

        // Current hatching: one hard step of light, so the surface has drawn
        // texture rather than a moving noise field.
        float w = sin(vWorld.x * 0.35 + vWorld.z * 0.22 + uTime * 1.2)
                + sin(vWorld.x * 0.17 - vWorld.z * 0.40 + uTime * 0.9) * 0.7
                + sin(vWorld.x * 0.9 - vWorld.z * 0.7 + uTime * 2.3) * 0.35;
        col *= w > 0.55 ? 1.045 : (w < -0.9 ? 0.955 : 1.0);

        vec3 paint = texture2D(uWaterTex, vWorld.xz * 0.016 + vec2(uTime * 0.003, uTime * 0.005)).rgb;
        col = mix(col, paint * uPaintTint, uPaintMix);

        // a hard, sparse sun glint: a few white dashes, not a twinkle field
        float sparkle = smoothstep(0.982, 0.995, noise(vWorld.xz * 1.7 + vec2(uTime * 0.3, -uTime * 0.45)));
        col += vec3(1.0, 0.98, 0.90) * sparkle * 0.10;

        // choppy current lines: flat lighter bands that run downstream
        float chop = smoothstep(0.72, 0.78, sin(vUv.y * 9.0 + vUv.x * 4.0 - uTime * 2.2) * 0.5 + 0.5);
        col += vec3(0.055, 0.065, 0.06) * chop;

        float fine = noise(vWorld.xz * 0.55 + vec2(-uTime * 0.25, uTime * 0.2));
        float patches = 0.0;
        // a narrow, broken foam line at the waterline; the old wide band
        // bleached the whole near bank white
        float bank = smoothstep(0.955, 1.0, across) * smoothstep(0.46, 0.80, noise(vWorld.xz * 0.85 + vec2(0.0, -uTime * 0.4)));
        float foam = clamp(patches + bank * 0.8, 0.0, 0.85);

        // Narrow gorges get white water. The streaks run WITH the current:
        // vUv.y is arc length along the channel, so streaking it (and scrolling
        // it downstream) reads as current lines rather than a flat white wash.
        float rapid = smoothstep(0.45, 1.0, vNarrow) * uRapids;
        float streakField = noise(vec2(vUv.x * 7.0 + vWorld.x * 0.05, vUv.y * 1.7 - uTime * 1.6));
        float rapidStreak = smoothstep(0.62, 0.92, streakField);
        foam = clamp(foam + rapid * rapidStreak * 0.42, 0.0, 0.80);

        #else
        // Work in channel metres, not a world axis: current follows the turns
        // and the undisturbed surface normal follows the grade over a crest.
        vec2 right = normalize(vChannel.xy);
        vec2 downstream = vec2(-right.y, right.x);
        float lateral = vChannel.w;
        float rapid = vNarrow * uRapids;
        // Broad, slow colour strokes first. Leave the short waves to the
        // mipmapped slope field; they must not switch whole reflections on/off.
        float day = smoothstep(0.24, 0.78, uReflectTint.g);
        float detail = 1.0 - smoothstep(9.0, 34.0, vFogDepth);
        float pool = noise(vWorld.xz * 0.16 + vec2(0.013, -0.024) * uTime);
        vec2 river = vec2(lateral / 16.0 + (pool - 0.5) * 0.085, vUv.y);
        vec4 rollers = texture2D(uRipples, river * vec2(0.69, uRollScale) - vec2(0.005, 0.034) * uTime);
        vec4 swell = texture2D(uRipples, river - vec2(0.009, 0.108) * uTime);
        vec2 slope = (mix(rollers.rg, swell.rg, 0.48) - 0.5) * vec2(0.51, 0.69);
        float froth = mix(rollers.a, swell.a, 0.38);
        #ifdef FINE_RIPPLES
          vec4 fine = texture2D(uRipples, river * vec2(-2.4, 2.0)
                             + (swell.rg - 0.5) * 0.022 - vec2(0.03, 0.24) * uTime);
          slope += (fine.rg - 0.5) * vec2(-0.13, 0.16) * detail;
          froth = mix(froth, fine.a, 0.26 * detail);
        #endif
        slope *= 1.0 + rapid * 0.52 + uRain * 0.24;
        vec2 grad = right * slope.x + downstream * (slope.y + vChannel.z);
        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        float bankDist = vUv.x - abs(lateral - vBankOffset);
        float shelfDist = bankDist + (pool - 0.5) * 4.5 + (swell.b - 0.5) * 1.25;
        float shoal = 1.0 - smoothstep(0.55, 5.0, shelfDist);
        float tone = pool + (rollers.b - 0.5) * 0.48 + (froth - 0.5) * 0.17;
        float trough = smoothstep(0.38, 0.68, tone);
        float jade = 1.0 - smoothstep(0.18, 0.43, tone);
        vec3 deep = uDeep * mix(vec3(1.0), vec3(0.94, 0.55, 0.37), day);
        vec3 col = mix(uMid * vec3(1.0, 0.82, 0.91), deep, trough);
        col = mix(col, uShallow, max(shoal * 0.81, jade * 0.70));
        col *= mix(vec3(1.0), vBiomeTint, 0.42);
        col *= 0.89 + (swell.b - 0.5) * 0.35 + dot(N, uSunDir) * 0.13;
        if (uPaintMix > 0.0) {
          vec3 paint = texture2D(uWaterTex, vWorld.xz * 0.016 + slope * 0.02).rgb;
          col = mix(col, paint * uPaintTint, uPaintMix);
        }

        // Sample the existing sun shadow near the player; fade before the
        // travelling shadow camera boundary. The low tier has no shadow pass.
        float lit = 1.0;
        #ifdef FINE_RIPPLES
          lit = mix(getShadowMask(), 1.0, smoothstep(38.0, 65.0, vFogDepth));
        #endif
        float shelter = 1.0 - smoothstep(-0.55, 1.8 + vNarrow, bankDist);
        float exposure = (1.0 - 0.42 * shelter) * (0.78 + 0.22 * lit);
        col *= mix(vec3(0.72, 0.88, 0.96), vec3(1.0), exposure) * exposure;

        // Reflected cliff shade crosses the current in broad, cool strokes.
        float shade = 1.0 - smoothstep(0.28, 0.68, rollers.b + 0.21 * (swell.b - 0.5));
        col *= mix(vec3(1.0), vec3(0.38, 0.52, 0.58), day * shade * detail);

        // A single perturbed lookup into the startup capture, veiled with the
        // current weather's horizon. No additional camera or reflection pass.
        float grazing = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.014 + 0.19 * pow(grazing, 3.0);
        vec3 R = reflect(-V, N);
        vec3 reflected = textureCube(uEnv, R).rgb * uReflectTint;
        reflected = mix(min(reflected, vec3(1.1)), uFogColor, 0.18);
        float sky = smoothstep(0.23, 0.65, R.y + (pool - 0.5) * 0.34);
        reflected = mix(reflected, uFogColor * vec3(0.74, 0.98, 1.12), sky * day * 0.55);
        col = mix(col, reflected, fresnel * (1.0 - 0.48 * shelter));
        float alignment = clamp(dot(R, uSunDir), 0.0, 1.0);
        float shine = 0.16 * pow(alignment, 11.0) + 0.62 * pow(alignment, 48.0);
        col += uSunLight * shine * (0.12 + 0.88 * lit) * (1.0 - shelter);

        // Swatches are anchored to river metres. Derivatives select a coarse
        // mip on the horizon, so sharp broken crests do not turn to sparkles.
        vec2 reachUV = vec2(lateral * 0.18, vUv.y * 3.0 - uTime * 0.086);
        // Bias only the fast, world-locked detail. Boat-local foam is coherent
        // from frame to frame and can keep its fine strokes.
        vec3 riverPaint = texture2D(uBrush, reachUV + (rollers.rg - 0.5) * 0.15, 1.45 * uWake).rgb;
        float chop = (riverPaint.b - 0.5) * detail * 0.75;
        float riffle = noise(vWorld.xz * 0.28 + (swell.rg - 0.5) * 0.16);
        float boil = clamp(rapid + shoal * 0.75 + smoothstep(0.52, 0.84, riffle) * 0.82, 0.0, 1.0);
        float broken = dot(riverPaint, vec3(0.58, 0.31, 0.11));
        // Reserve cool dark pockets between sky reflections, even on sunny reaches.
        float cut = smoothstep(0.29, 0.76, riverPaint.g + chop * 0.60 + (tone - 0.5) * 0.36);
        col = mix(col, deep * vec3(0.78, 0.97, 0.82), cut * detail * 0.48);
        col *= 1.0 + 0.66 * chop;
        // Intersect the reflected ray with the banks at this station. A ray
        // that hits a low ledge picks up umber and olive instead of blue sky.
        // This tracks turns without rendering the entire valley twice.
        float raySide = dot(mix(R.xz, -V.xz, 0.65), right);
        float bankRun = vUv.x - sign(raySide) * (lateral - vBankOffset);
        float hitY = max(0.0, mix(R.y, V.y, 0.65)) * max(0.0, bankRun) / max(0.055, abs(raySide));
        float occlusion = (1.0 - smoothstep(1.5, 8.0, hitY)) * smoothstep(0.03, 0.48, abs(raySide));
        float fringe = 1.0 - smoothstep(0.15, 0.54, bankDist / vUv.x + chop * 0.32);
        float shoreShade = max(occlusion * 0.80, fringe * 0.86) * detail;
        float kelp = smoothstep(0.29, 0.62, riverPaint.g + 0.18 * (tone - 0.5));
        vec3 reflectedBank = mix(vec3(0.098, 0.034, 0.025), vec3(0.031, 0.045, 0.036), kelp);
        reflectedBank *= 0.54 + 0.91 * riverPaint.r + 0.52 * chop;
        col = mix(col, reflectedBank, day * shoreShade);
        float skyStroke = smoothstep(0.68, 0.84, riverPaint.r + 0.32 * chop);
        col = mix(col, uShallow * 1.1, skyStroke * detail * 0.68);
        float lace = bankDist + (0.5 - broken) * 2.35 + (0.5 - riffle) * 1.32;
        float bank = 1.0 - smoothstep(0.12, 1.16, lace);
        float comb = broken + (swell.b - 0.5) * 0.23 + (froth - 0.5) * 0.21;
        float threads = smoothstep(0.68, 0.83, comb + 0.10 * boil);
        float foam = max(bank * (0.52 + 0.55 * broken), threads * (0.28 + 0.72 * boil));
        foam *= (0.63 + 0.37 * exposure) * (0.56 + 0.44 * detail);
        col = mix(col, uShallow, boil * (0.06 + 0.24 * threads));
        #endif

        // Positive behind is aft. Keep the two shoulders and jet wash off the bow.
        vec2 toFrag = vWorld.xz - uBoat;
        float behind = -dot(toFrag, uBoatDir);
        float acrossHull = dot(toFrag, vec2(uBoatDir.y, -uBoatDir.x));
        float side = abs(acrossHull);
        #ifdef CEL_WATER
          float spread = 0.68 + max(0.0, behind) * 0.24;
          float shoulder = 1.0 - smoothstep(0.06, 0.62, abs(side - spread));
          float jet = 1.0 - smoothstep(0.15, spread, side);
          float wake = smoothstep(0.65, 2.25, behind) * (1.0 - smoothstep(3.0, 14.0, behind))
                     * (shoulder * 0.62 + jet * 0.48) * uWake;
          wake *= smoothstep(0.21, 0.78, noise(toFrag * 2.4 + uBoatDir * uTime * 6.0));
          foam = clamp(foam + wake, 0.0, 0.85);
        #else
          // The two broken lips diverge, then dissolve. The broad jet behind
          // them carries blue holes and small detached islands of white foam.
          float aft = max(0.0, behind);
          vec2 wakeUV = vec2(acrossHull, behind - uTime * 0.78);
          vec3 wash = texture2D(uBrush, wakeUV * vec2(0.39, 0.25)).rgb;
          vec3 flecks = texture2D(uBrush, wakeUV * vec2(0.75, 0.55)
                               + (wash.rg - 0.5) * 0.095 + vec2(0.0, uTime * 0.14)).rgb;
          float brush = (wash.r - 0.5) * 0.70 + (flecks.b - 0.5) * 0.44;
          float curl = (wash.g - 0.5) * 0.62 + brush * 0.34;
          float roll = side - 0.94 - aft * 0.37 + curl;
          float width = 0.32 + min(aft, 3.4) * 0.087;
          float rim = 1.0 - smoothstep(0.02, 0.18, abs(roll - width * 1.2));
          float shoulder = 1.0 - smoothstep(0.16, 1.26, abs(roll) / width - brush);
          shoulder = max(shoulder, rim * smoothstep(0.27, 0.59, wash.r));
          shoulder *= smoothstep(-1.15, 0.50, behind) * (1.0 - smoothstep(1.55, 4.45, aft));
          float jet = 1.0 - smoothstep(0.31, 0.89 + aft * 0.055, side + curl);
          jet *= smoothstep(1.72, 2.34, behind) * (1.0 - smoothstep(4.0, 10.0, aft));
          float trail = max(shoulder, jet) * smoothstep(0.01, 0.82, uWake);
          float whitewash = smoothstep(0.12, 0.81, trail * 0.73 + brush * 1.20 + 0.32 * (wash.g - 0.5));
          foam = max(foam, whitewash * smoothstep(0.0, 0.24, trail));
          col *= 1.0 - 0.36 * trail * (1.0 - whitewash);
        #endif
        if (uPaintMix > 0.0) {
          float foamTex = texture2D(uFoamTex, vWorld.xz * 0.045 + vec2(-uTime * 0.01, uTime * 0.02)).a;
          foam = clamp(foam + foamTex * 0.15 * uPaintMix, 0.0, 0.95);
        }
        #ifndef CEL_WATER
          // Reserve warm paper white for the thickest caps after tone mapping.
          foam *= 0.54 + 0.46 * smoothstep(0.42, 0.90, foam);
          float white = smoothstep(0.36, 0.95, foam);
          vec3 milk = uFoam * mix(0.66, 1.82, day) * mix(0.48, 1.0, white);
          milk *= clamp(1.0 + chop * 0.56 + brush * trail, 0.48, 1.30);
          col = mix(col, milk, foam * (0.54 + white * 0.46));
        #else
        col = mix(col, uFoam, foam);
        // One band of sky reflection on the far water instead of a Fresnel
        // slope: in cel terms the distance reads as a flat sheet of reflected
        // sky, and the near water keeps its painted colour.
        float grazing = 1.0 - clamp(dot(V, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
        float skyBand = grazing > 0.72 ? 1.0 : 0.0;
        if (skyBand > 0.5) {
          vec3 refl = textureCube(uEnv, reflect(-V, vec3(0.0, 1.0, 0.0))).rgb * uReflectTint;
          col = mix(col, refl, 0.10);
        }
        #endif

        if (uRain > 0.01) {
          float drops = smoothstep(0.955, 1.0, noise(vWorld.xz * 7.5 + vec2(uTime * 2.2, -uTime * 3.1)));
          col += vec3(0.62, 0.72, 0.74) * drops * uRain * 0.20;
          col *= 1.0 - 0.14 * uRain;
        }
        float fog = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Water';
  mesh.receiveShadow = mat.lights;
  const debugMode = new URLSearchParams(location.search).get('water');
  // Only the breaking lips rise off the river. A small hull-local sheet keeps
  // the silhouette curved in the low chase view without tessellating the course.
  const surface = new THREE.Vector3();
  let lips, station = 0;
  if (!isCel && debugMode !== 'basic') {
    const u = mat.uniforms;
    const lipMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: {
        uSurface: { value: surface }, uBoat: u.uBoat, uBoatDir: u.uBoatDir,
        uTime: u.uTime, uWake: u.uWake, uFoam: u.uFoam, uBrush: u.uBrush,
        uRipples: u.uRipples, uReflectTint: u.uReflectTint,
      },
      vertexShader: /* glsl */ `
        uniform vec2 uBoat, uBoatDir;
        uniform vec3 uSurface;
        uniform float uTime, uWake;
        varying vec2 vStroke;
        varying float vLift;
        void main() {
          float aft = uv.y * 6.0 - 1.25;
          float side = sign(position.x);
          float x = abs(position.x);
          float t = aft * 2.7 - uTime * 3.4 + side * 1.8;
          float curl = 0.12 * sin(t) + 0.08 * sin(t * 2.3 + side);
          float spread = 0.94 + max(0.0, aft) * 0.37;
          float span = 0.64 + max(0.0, aft) * 0.055;
          float edge = (x - 0.6) / 0.4;
          float reach = min(1.0, x / 0.6) * (spread + curl) + max(edge, 0.0) * span;
          float drive = smoothstep(0.01, 0.76, uWake);
          vLift = smoothstep(-1.25, 0.65, aft) * (1.0 - smoothstep(1.2, 3.95, aft)) * drive;
          float cap = 1.0 - smoothstep(0.0, 0.92, abs(edge));
          float lift = vLift * (0.51 + curl) * cap;
          vec2 delta = vec2(uBoatDir.y, -uBoatDir.x) * (reach * side) - aft * uBoatDir;
          vec2 p = uBoat + delta;
          float y = uSurface.y + dot(uSurface.xz, delta) + lift;
          vStroke = vec2(edge, aft + side * 3.7);
          gl_Position = projectionMatrix * viewMatrix * vec4(p.x, y, p.y, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uRipples, uBrush;
        uniform vec3 uFoam, uReflectTint;
        uniform float uTime;
        varying vec2 vStroke;
        varying float vLift;
        void main() {
          vec2 flow = vStroke - vec2(0.0, uTime * 0.85);
          vec4 grain = texture2D(uRipples, flow * vec2(0.15, 0.085));
          vec3 paint = texture2D(uBrush, flow * vec2(0.48, 0.34) + (grain.rg - 0.5) * 0.18).rgb;
          float bristle = dot(paint, vec3(0.47, 0.27, 0.26));
          float edge = abs(vStroke.x + (grain.b - 0.5) * 0.26 + (paint.g - 0.5) * 0.37);
          float cap = 1.0 - smoothstep(0.02, 0.74, edge + (0.49 - bristle) * 1.7);
          float alpha = cap * smoothstep(0.0, 0.70, vLift) * smoothstep(0.19, 0.44, paint.r);
          float day = smoothstep(0.24, 0.78, uReflectTint.g);
          vec3 ink = mix(vec3(0.36, 0.61, 0.65), vec3(1.0), cap);
          gl_FragColor = vec4(uFoam * ink * mix(0.65, 1.83, day) * (0.68 + bristle * 0.65), alpha);
        }
      `,
    });
    lips = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 40, 36), lipMat);
    lips.name = 'Breaking bow waves';
    lips.visible = lips.frustumCulled = false;
    lips.renderOrder = 2;
    mesh.add(lips);
  }
  if (debugMode === 'basic') mesh.material = new THREE.MeshBasicMaterial({ color: C('#2f8fa3'), side: THREE.DoubleSide });
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return {
    mesh,
    update(t, boatPos, wake, boatDir) {
      mat.uniforms.uTime.value = t;
      if (boatPos) mat.uniforms.uBoat.value.set(boatPos.x, boatPos.z);
      if (boatDir) mat.uniforms.uBoatDir.value.set(boatDir.x, boatDir.z).normalize();
      // A dry hull must stop projecting its wash onto the moving surface immediately.
      mat.uniforms.uWake.value = THREE.MathUtils.clamp(wake, 0, 1);
      if (lips) {
        lips.visible = !!boatPos && wake > 0.01;
        if (lips.visible) {
          const hit = track.project(boatPos, station, 12);
          station = hit.index;
          const slope = track.slopes[station];
          surface.set(hit.tangent.x * slope, hit.height - 0.07, hit.tangent.z * slope);
        }
      }
    },
  };
}


const ROCK_NOISE_GLSL = /* glsl */ `
  varying vec3 vRockPos;
  float rhash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float rnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rhash(i + vec3(0,0,0)), rhash(i + vec3(1,0,0)), f.x),
                   mix(rhash(i + vec3(0,1,0)), rhash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rhash(i + vec3(0,0,1)), rhash(i + vec3(1,0,1)), f.x),
                   mix(rhash(i + vec3(0,1,1)), rhash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

`;

function rockMaterial(isCel, stoneMap) {
  const mat = toonMaterial({
    vertexColors: true, ramp: RAMP_ROCK, side: THREE.DoubleSide, flatShading: isCel,
  });
  if (!stoneMap || isCel) return mat;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uStone = { value: stoneMap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aAboveRiver;
        varying vec3 vRockPos;
        varying float vAboveRiver;
        varying vec2 vStoneUV;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRockPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vAboveRiver = aAboveRiver;
        vStoneUV = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + ROCK_NOISE_GLSL + '\nuniform sampler2D uStone; varying vec2 vStoneUV; varying float vAboveRiver;')
      // Keep the fill on the lee side, but light the relief continuously rather
      // than snapping each tiny variation in normal to one of three toon bands.
      .replace('#include <gradientmap_pars_fragment>', `
        vec3 getGradientIrradiance(vec3 n, vec3 l) {
          return vec3(0.40 + 0.60 * smoothstep(-0.75, 0.94, dot(n, l)));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float closeUp = 1.0 - smoothstep(8.0, 84.0, distance(vRockPos, cameraPosition));
        float patchTone = rnoise(vRockPos * vec3(0.095, 0.15, 0.095));
        // The bedding wraps once around the whole valley. Y is geological
        // elevation, not local river height: cuts run through sloping banks.
        vec2 uvStone = vStoneUV + vec2(0.035, 0.048) * (patchTone - 0.5);
        vec3 bed = texture2D(uStone, uvStone).rgb - 0.5;
        vec3 chips = texture2D(uStone, uvStone * vec2(-3.0, 2.6) + vec2(0.37, 0.81), 0.36).rgb - 0.5;
        float runnel = rnoise(vRockPos * vec3(0.51, 0.055, 0.51));
        float grain = 0.5 + chips.b;
        float seam = max(0.0, -bed.r);
        float stain = smoothstep(0.52, 0.84, runnel + chips.g * 0.43);
        float split = mix(0.0, bed.r + chips.r * 0.42, closeUp);
        float stroke = closeUp * (bed.b * 0.60 + chips.b * 0.34);
        float face = smoothstep(0.29, 0.68, patchTone + (runnel - 0.5) * 0.4 + bed.g * 0.75);
        vec3 pigment = mix(vec3(0.47, 0.39, 0.51), vec3(1.09, 1.06, 1.04), face);
        pigment *= mix(vec3(1.0), vec3(0.54, 0.48, 0.56), closeUp);
        diffuseColor.rgb *= pigment * clamp(0.95 + 1.65 * split + stroke + bed.g * 1.1, 0.18, 1.96);
        // Warm mineral edge on the sunward lip, reflected violet in its cut.
        diffuseColor.rgb += vec3(0.33, 0.17, 0.079) * max(0.0, split) * (0.36 + face);
        diffuseColor.rgb += vec3(0.011, 0.012, 0.025) * (1.0 - face) * (0.36 + seam);

        // Height is relative to this station's water, even on the steep climbs.
        // Irregular capillary streaks reach above a cool, dark wet toe.
        float waterline = vAboveRiver - (0.38 + 0.64 * runnel + 1.05 * stain + 0.18 * grain);
        float wet = 1.0 - smoothstep(-0.28, 0.37, waterline);
        float tideMark = 1.0 - smoothstep(0.04, 0.24, abs(waterline - 0.31));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.70, 0.79), wet);
        diffuseColor.rgb *= 1.0 + 0.16 * tideMark * closeUp;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Resolve the relief in view space, matching Three's lighting normal.
        // Screen derivatives reuse the colour samples, with no extra noise taps.
        float relief = 0.070 * runnel + 0.012 * split + 0.042 * bed.g + 0.005 * grain;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 rx = cross(sy, normal), ry = cross(normal, sx);
        float det = dot(sx, rx);
        vec3 delta = dFdx(relief) * rx + dFdy(relief) * ry;
        normal = normalize(normal - closeUp * sign(det) * delta / max(abs(det), 1e-7));
      `)
      .replace('#include <opaque_fragment>', `
        float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight += reflectedLight.indirectDiffuse * vec3(0.15, 0.51, 0.72) * wet * grazing;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'bedded-sandstone';
  return mat;
}

// ------------------------------------------------------------------ canyon walls
// A slot canyon: the bank rises almost sheer out of the water, then the face
// steps back in a few big ledges. The old build's silhouette was this steep,
// and it is what makes the gorge read as a tight slot rather than a bowl.
const WALL_ROWS = [
  { off: 0.35, y: -4.8 },
  { off: 1.00, y: 0.4 },
  { off: 2.20, y: 6.6 },
  { off: 3.30, y: 11.4 },  // ledge lip
  { off: 2.95, y: 16.2 },  // steps back in: an overhang, so the lip casts shade
  { off: 5.20, y: 22.6 },
  { off: 4.60, y: 27.6 },  // second overhang
  { off: 8.40, y: 34.0 },
  { off: 7.80, y: 38.8 },
  { off: 13.5, y: 44.5 },
];

// periodic sums of sines: t=0 and t=1 close the loop seamlessly
function psum(a, terms) {
  let v = 0;
  for (const [k, amp, ph] of terms) v += amp * Math.sin(a * k + ph);
  return v;
}

// value noise without a texture: deterministic, cheap, closes over the loop
function h2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vn(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = h2(xi, zi), b = h2(xi + 1, zi);
  const c = h2(xi, zi + 1), d = h2(xi + 1, zi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// Open saddles between tall buttresses. Share this silhouette with ledge
// vegetation and waterfall lips; leave the collision line at the water intact.
export function wallProfile(t, side, rowIndex, narrowK = 1, cel = false) {
  const row = WALL_ROWS[rowIndex];
  const a = Math.PI * 2 * t;
  // narrower channel => walls squeeze in and tower higher
  const hf = (0.84 + 0.30 * psum(a, [[3, 1, side * 1.15 + 0.3], [5, 0.55, side * 2.7], [8, 0.3, 1.9]]) * 0.7) * (1 + (narrowK - 1) * 0.18);
  // The gorge walls are not a smooth extrusion: the offset wobbles in and out
  // station by station. The wobble has to be strong relative to the row
  // offsets, otherwise the outer rows flatten into one parallel ribbon.
  const phase = rowIndex * 2.37 + side * 1.7;
  const buttress = 1
    + 0.26 * Math.sin(a * 9 + phase)
    + 0.16 * Math.sin(a * 17 + rowIndex * 3.1 + side * 0.7)
    + 0.09 * Math.sin(a * 29 + phase * 1.9);
  const jitter = (0.80 + 0.34 * (0.5 + 0.5 * psum(a, [[7, 1, rowIndex * 1.7 + side * 0.9], [13, 0.6, rowIndex * 2.3], [21, 0.35, side * 3.1]]))) * buttress;
  let y = row.y * Math.max(0.55, hf) + psum(a, [[11, 0.9, rowIndex * 1.3], [17, 0.5, side * 2.2]]) + vn(t * 30, rowIndex * 5.1 + side) * 1.1 - 0.55;
  if (rowIndex >= 8) {
    // upper thirds: towers and saddles along the rim
    const rim = vn(t * 64 + side * 13.7, rowIndex * 9.3 + side * 4.1) - 0.5;
    y += rim * (1.1 + (rowIndex - 8) * 1.6);
  }
  if (cel) return { off: row.off * jitter, y };
  const tower = THREE.MathUtils.smoothstep(Math.sin(8 * a + side * 2.3) + 0.6 * Math.sin(15 * a - side), 0.28, 1.45);
  const rise = 0.235 + tower * 0.20 + 0.038 * Math.cos(3 * a);
  const shelf = Math.max(0, rowIndex - 2);
  // Alternate overhangs and recessed benches; natural light catches the
  // upper faces and leaves a connected, dark stripe underneath each lip.
  const bench = (rowIndex === 3 || rowIndex === 5 || rowIndex === 7) ? 0.95 : 0;
  const off = row.off * (0.55 + jitter * 0.45) + shelf * 0.73 + bench;
  return { off, y: rowIndex < 2 ? y : 0.9 + y * rise };
}

export function createCanyonWalls(track, stoneMap) {
  const positions = [];
  const colors = [];
  const indices = [];
  const aboveRiver = [];
  const rockUV = [];
  const repeats = Math.round(track.totalArc / 14);
  let base = 0;
  // Facet size: ~3 m quads. 2 m quads turned the gorge into a scatter of
  // small triangles up close; 3 m slabs read as stone.
  const step = 3;
  const stations = Math.floor(track.samples / step);
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / (2 * track.widths.length);
  // Layer palette: wet toe, shadow bank, terracotta, warm ochre, rose face,
  // pale sunlit ledges, then the sequence repeats and darkens to the rim.
  const rowColors = [
    PALETTE.rockWet, PALETTE.rockShadow, PALETTE.rockRed, PALETTE.rockLit,
    PALETTE.rockOchre, PALETTE.rockSunlit, PALETTE.rockRose, PALETTE.rockLit,
    PALETTE.rockOchre, PALETTE.rockShadow,
  ];
  // Three strata families. Each stretch of the loop leans to one of them, so a
  // lap passes pale-gold walls, then terracotta, then rose — the gorge reads as
  // different rock instead of one brown tube for the whole circuit. The blend
  // is a smooth field of t, so there is no visible seam where they change.
  // A common sandstone base under every biome, with ochre caps and cool
  // rose reflected light instead of recolouring entire cliffs violet/green.
  const layerLight = [0.55, 0.68, 0.92, 1.07, 0.62, 1.1, 0.68, 1.0, 0.78, 1.22];
  const rust = C('#a24935'), sandstone = C('#e6a379'), plum = C('#965657');
  const moss = C('#6d7533');
  // INKWELL RUSH paints its own cliff instead of borrowing the sandstone
  // strata: ink-blue shadow, cream sun face, coral and lime accents at the same
  // layer rows. The cel post pass then snaps these into flat panels and inks
  // their edges, so the wall reads as an animation background.
  const CEL_ROW_COLORS = [
    '#24406e', '#3b5f96', '#a9c3dc', '#fff2d8', '#ffd3a8', '#ffe8c6',
    '#ffab9a', '#ffd8c2', '#aacbe3', '#33507c',
  ].map((h) => new THREE.Color(h));
  const CEL_ACCENTS = ['#2f7fe0', '#ff6b5a', '#7fe0a8', '#ffd166'].map((h) => new THREE.Color(h));
  const isCel = track.def.style === 'cel';
  const biomeW = [];
  for (let i = 0; i <= stations; i++) {
    const s = i === stations ? 0 : i * step;
    biomeW.push(track.biomeWeights(s / track.samples));
  }

  const banks = {};
  if (!isCel) shorelines.set(track, banks);
  for (const side of [-1, 1]) {
    const start = base;
    const bank = banks[side] = new Float32Array(track.samples);
    let last = 0;
    for (let i = 0; i <= stations; i++) {
      const s = i === stations ? 0 : i * step;
      const t = s / track.samples;
      const c = track.pts[s];
      const r = track.rights[s];
      const hw = track.halfWidthAt(t);
      const narrowK = THREE.MathUtils.clamp(avgHalf / Math.max(4, hw), 0.8, 1.6);
      let prevHeight, prevLat;
      let toe = hw + 0.9;
      for (let row = 0; row < WALL_ROWS.length; row++) {
        const p = wallProfile(t, side, row, narrowK, isCel);
        const a = Math.PI * 2 * t;
        // geometry varies slowly along the loop; fast t-frequency terms made
        // every station fold in and out, which read as vertical curtain pleats
        const along = psum(a, [[5, 1, side * 0.8 + row * 0.6], [9, 0.45, row * 0.9 + side * 1.3]]) * (0.5 + row * 0.28);
        const ledge = 0.5 * Math.sin(row * 2.3 + side * 0.9 + a * 3)
                    + 0.28 * Math.sin(row * 4.1 + side * 2.1 + a * 7);
        // per-vertex facet: a few decimetres of lateral and vertical noise.
        // Two scales: a boulder-sized one that breaks the ledge line, and a
        // metre-scale one that gives each quad its own plane.
        const facet = (vn(s * 0.42 + side * 17.3, row * 3.7 + side * 5.1) - 0.5);
        const facet2 = (vn(s * 0.16 + side * 41.9, row * 5.3 + side * 13.7) - 0.5);
        const facetY = (vn(s * 0.37 + side * 31.7, row * 7.3 + side * 11.9) - 0.5);
        const facet3 = (vn(s * 1.35 + side * 23.9, row * 9.1 + side * 7.3) - 0.5);
        // two-dimensional crinkle in (along, height): breaks the long vertical
        // "curtain" folds a purely along-station noise produces when the wall
        // is seen at a shallow angle
        const yGuess = c.y + p.y;
        const facetW = (vn(yGuess * 0.20 + side * 29.7, s * 0.26 + side * 13.1) - 0.5);
        const facetW2 = (vn(yGuess * 0.55 + side * 5.9, s * 0.55 + side * 41.3) - 0.5);
        const lat = hw + p.off + ledge * 0.55 + along * (isCel ? 1 : 0.74)
                  + facet * (0.55 + row * 0.08)
                  + facet2 * (0.30 + row * 0.16)
                  + facet3 * 0.10 + facetW * 0.75 + facetW2 * 0.22;
        const x = c.x + r.x * side * lat;
        const z = c.z + r.z * side * lat;
        const relief = psum(a, [[7, 0.7, row * 2.1 + side], [13, 0.4, side * 1.5]]) * 0.7
                + facetY * (0.85 + row * 0.42) + facet3 * 0.22 * (0.4 + row * 0.1)
                + facetW * 0.42 + facetW2 * 0.12;
        const y = c.y + p.y + relief * (isCel || row < 2 ? 1 : 0.36);
        positions.push(x, y, z);
        const height = y - c.y + 0.1;
        if (prevHeight < 0 && height >= 0) {
          toe = THREE.MathUtils.lerp(prevLat, lat, -prevHeight / (height - prevHeight));
        }
        prevLat = lat;
        prevHeight = height;
        if (!isCel && stoneMap) {
          aboveRiver.push(height);
          const u = i === stations ? repeats : track.arc[s] * repeats / track.totalArc;
          rockUV.push(u + side * 0.21, (y + p.off * 0.16 - c.y * 0.32) / 9.5);
        }

        // Layer colour: the row decides the base tone, then the station noise
        // varies it so a single layer is not one flat strip. No large sine
        // banding in world height: that was what turned the wall into smeared
        // wood grain.
        const baseCol = new THREE.Color(isCel ? CEL_ROW_COLORS[row] : rowColors[row]);
        // per-quad tone variation sampled in world space, so neighbouring
        // quads differ instead of forming one long strip along the channel
        const varN = vn(x * 0.33 + side * 3.7, z * 0.33 + row * 2.9);
        // height-varying term: makes the four corners of a quad differ, so the
        // flat-shaded face gets a real gradient instead of one constant tint
        const varY = vn((y - c.y) * 0.55 + side * 7.3, s * 0.31 + row * 3.1);
        // this station's strata family, blended smoothly around the loop
        const strataMix = vn(Math.cos(Math.PI * 2 * t) * 1.25 + 11.3, Math.sin(Math.PI * 2 * t) * 1.25 + 4.1);
        const col = baseCol.clone();
        if (isCel) {
          // Flat cel cliff: four broad colour zones round the loop, one accent
          // per zone. No grime, no bedding sine — the post pass draws the
          // panels and their ink, and this layer only has to supply clean,
          // saturated plane colours to snap.
          const zone = Math.floor(THREE.MathUtils.clamp(
            (vn(Math.cos(Math.PI * 2 * t) * 0.9 + 5.2, Math.sin(Math.PI * 2 * t) * 0.9 + 1.7) - 0.06) * 2.4, 0, 3.999
          ));
          col.lerp(CEL_ACCENTS[zone], 0.16);
          // a flat two-tone break down the wall: lower rows a touch cooler so
          // the waterline plate separates from the sunlit face above it
          col.multiplyScalar(row < 2 ? 0.86 : 1.0);
          // hard step per station so adjacent panels differ (the pass will
          // posterise further, but a visible station-to-station step is what
          // makes the facets read as drawn planes)
          col.multiplyScalar(varN > 0.56 ? 1.07 : varN < 0.3 ? 0.93 : 1.0);
          colors.push(col.r, col.g, col.b);
          continue;
        }
        const bw = biomeW[i];
        const sunFace = THREE.MathUtils.smoothstep(strataMix, 0.34, 0.76);
        col.lerp(rust, 0.43).lerp(sandstone, sunFace * 0.24 + bw.sunset * 0.10);
        col.lerp(plum, 0.12 + 0.18 * bw.crystal);
        if (row > 2 && row % 2 === 1) {
          const growth = vn(x * 0.21 + 4.4, z * 0.21 + row * 1.7);
          col.lerp(moss, bw.oasis * THREE.MathUtils.smoothstep(growth, 0.56, 0.78) * 0.48);
        }
        // Deep overhangs frame pale shelves, with a warmer cap at the rim.
        col.multiplyScalar(layerLight[row]);
        col.multiplyScalar(0.78 + 0.34 * varN);
        col.multiplyScalar(0.82 + 0.32 * varY);
        // drifting bedding planes: the wall layers lighten and darken in soft
        // banks of unequal thickness like real strata. Kept weak and warped so
        // it reads as rock, not as painted stripes.
        const band = 0.5 + 0.5 * Math.sin((y - c.y) * 0.82
          + vn(x * 0.045 + side * 2.3, z * 0.045 + 6.1) * 4.6);
        col.lerp(new THREE.Color(PALETTE.rockShadow), (1 - band) * 0.18);
        // pale dry band just above the waterline, dark stain at the toe
        const above = y - c.y;
        const stain = THREE.MathUtils.clamp(1 - above / 1.6, 0, 1);
        if (stain > 0) col.lerp(new THREE.Color('#2a1913'), stain * 0.58);
        const bleach = THREE.MathUtils.clamp((above - 2.2) / 1.5, 0, 1) * THREE.MathUtils.clamp(1 - (above - 4.0) / 1.8, 0, 1);
        if (bleach > 0) col.lerp(new THREE.Color('#e2c09b'), bleach * 0.34);
        // broad patch shading so a buttress face is not a flat slab
        const shade = 0.80 + 0.30 * vn(x * 0.07 + side * 5.7, z * 0.07 + 9.4);
        col.multiplyScalar(shade);
        colors.push(col.r, col.g, col.b);
      }
      // Interpolate the wall/water intersection onto the full track grid.
      if (i > 0) {
        const first = (i - 1) * step;
        const end = i === stations ? track.samples : s;
        for (let k = first; k < end; k++) bank[k] = THREE.MathUtils.lerp(last, toe, (k - first) / (end - first));
      }
      last = toe;
      base += WALL_ROWS.length;
    }
    for (let i = 0; i < stations; i++) {
      for (let row = 0; row < WALL_ROWS.length - 1; row++) {
        const a = start + i * WALL_ROWS.length + row;
        const b = a + WALL_ROWS.length;
        if (side === 1) indices.push(a, b, a + 1, b, b + 1, a + 1);
        else indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (aboveRiver.length) {
    geo.setAttribute('aAboveRiver', new THREE.Float32BufferAttribute(aboveRiver, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(rockUV, 2));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Smooth shading on the walls: flat per-triangle normals turned every
  // 3 m quad into a visible shard up close. The surface detail comes from the
  // rock shader (runnels, seams, normal relief), not from the facet count.
  // The cel circuit is the exception — its planes ARE the look, so it keeps
  // hard flat facets and skips the grime shader entirely.
  const mat = rockMaterial(isCel, stoneMap);
  // Preserve the waterline gradients and shared normals on ordinary cliffs.
  const wallGeo = isCel ? posterizeFacets(geo, 4) : geo;
  const mesh = new THREE.Mesh(wallGeo, mat);
  mesh.name = 'CanyonWalls';
  if (!isCel) mesh.add(createShore(track, banks));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ------------------------------------------------------------------ backdrop mesas
// On a closed circuit "120 m to the side of this station" can be 40 m from a
// different part of the same loop, which puts a mesa across the racing line.
// Only keep a mesa if it clears the whole centreline by its own radius.
function clearOfTrack(track, pos, radius) {
  const need = radius + 34;
  for (let i = 0; i < track.samples; i += 3) {
    const p = track.pts[i];
    const dx = p.x - pos.x;
    const dz = p.z - pos.z;
    if (dx * dx + dz * dz < need * need) return false;
  }
  return true;
}

export function createBackdrop(track, colliders = null) {
  const rng = mulberry32(77);
  const geos = [];
  let placed = 0;
  let attempts = 0;
  while (placed < 16 && attempts++ < 180) {
    const t = 0.055 + (placed / 16) * 0.90 + rng() * 0.02;
    const side = placed % 2 === 0 ? -1 : 1;
    const f = track.frameAt(t);
    const off = 120 + rng() * 150;
    const h = (30 + rng() * 45) * (track.def.style === 'cel' ? 1 : 0.62);
    const rad = 30 + rng() * 40;
    const pos = f.p.clone().addScaledVector(f.right, side * (f.halfWidth + off));
    if (!clearOfTrack(track, pos, rad)) continue;
    if (colliders && colliders.some((c) => Math.hypot(c.x - pos.x, c.z - pos.z) < rad + c.r + 20)) continue;

    // Stepped 3-tier stylized flat-top mesa (skirt, main cliff, sunlit cap)
    const sides = 6 + Math.floor(rng() * 3);
    const rotY = rng() * Math.PI * 2;
    const sx = 1;
    const sz = 0.72 + rng() * 0.48;
    const tiers = [
      { rTop: rad * 0.74, rBot: rad * 1.05, th: h * 0.34, y: h * 0.17, tint: 0.36 },
      { rTop: rad * 0.54, rBot: rad * 0.72, th: h * 0.46, y: h * 0.54, tint: 0.46 },
      { rTop: rad * 0.44, rBot: rad * 0.52, th: h * 0.22, y: h * 0.87, tint: 0.26 },
    ];
    const mesaHues = ['#93544c', '#76607a', '#b1765d', '#935563'];
    const baseHue = new THREE.Color(mesaHues[placed % mesaHues.length]);
    for (const tr of tiers) {
      const g = new THREE.CylinderGeometry(tr.rTop, tr.rBot, tr.th, sides, 1);
      g.translate(0, tr.y - 6, 0);
      g.rotateY(rotY);
      g.scale(sx, 1, sz);
      g.translate(pos.x, f.p.y - 6, pos.z);
      const col = baseHue.clone().lerp(new THREE.Color('#9ec4e2'), tr.tint + rng() * 0.15);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        arr[k * 3] = col.r;
        arr[k * 3 + 1] = col.g;
        arr[k * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      geos.push(g);
    }
    placed++;
  }
  if (!geos.length) {
    const empty = new THREE.Mesh(new THREE.BufferGeometry());
    empty.name = 'Backdrop';
    return empty;
  }
  const merged = mergeGeometries(geos, false);
  const mesh = new THREE.Mesh(
    merged,
    toonMaterial({ vertexColors: true, flatShading: true, ramp: RAMP_ROCK })
  );
  mesh.name = 'Backdrop';
  return mesh;
}

// ------------------------------------------------------------------ cartoon
// A cartoon cliff is a stack of flat colour slabs, not one smoothly
// interpolated sheet. Each wall quad is two triangles; averaging all six
// corners gives both halves the same tone (so no sawtooth along the diagonal),
// then the tone snaps to a few luminance bands. With the rock material's flat
// shading this turns the interpolated gradient into painted facets.
export function posterizeFacets(geo, levels = 5) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const col = g.attributes.color;
  if (!col) return g;
  const n = col.count;
  // Snap to the CENTRE of each band, not the nearest grid line, so dark rock
  // keeps a little colour instead of collapsing to black.
  const snap = (v) => (Math.floor(v * levels) + 0.5) / levels;
  for (let t = 0; t < n; t += 6) {
    const count = Math.min(6, n - t);
    let r = 0, gg = 0, b = 0;
    for (let k = 0; k < count; k++) {
      r += col.getX(t + k); gg += col.getY(t + k); b += col.getZ(t + k);
    }
    r /= count; gg /= count; b /= count;
    const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    const q = lum > 1e-5 ? snap(lum) / lum : 0;
    const R = Math.min(1, r * q);
    const G = Math.min(1, gg * q);
    const B = Math.min(1, b * q);
    for (let k = 0; k < count; k++) {
      col.setXYZ(t + k, R, G, B);
    }
  }
  col.needsUpdate = true;
  return g;
}

// ------------------------------------------------------------------ glb helpers
function loadGLB(url) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, resolve, undefined, reject);
  });
}

// Squash a group's static meshes into one mesh per material. The gate and ramp
// props are built from dozens of little cylinders/boxes that never move; at 4
// gates x 16 parts + 2 ramps x 23 parts they were ~110 draw calls (and the same
// again in the shadow pass) for a few thousand triangles. Animated parts
// (gates' banners) are passed in `keep` and left alone.
function mergeStaticMeshes(group, keep = []) {
  group.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const remove = [];
  group.traverse((o) => {
    if (!o.isMesh || keep.includes(o)) return;
    const rec = byMat.get(o.material) || { geos: [], cast: false, receive: false };
    const g = o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    rec.geos.push(g);
    rec.cast = rec.cast || o.castShadow;
    rec.receive = rec.receive || o.receiveShadow;
    byMat.set(o.material, rec);
    remove.push(o);
  });
  for (const o of remove) o.removeFromParent();
  for (const [mat, rec] of byMat) {
    if (rec.geos.some((g) => !g.index)) {
      rec.geos = rec.geos.map((g) => (g.index ? g.toNonIndexed() : g));
    }
    const merged = mergeGeometries(rec.geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = rec.cast;
    mesh.receiveShadow = rec.receive;
    group.add(mesh);
  }
}

function bakeGeometry(root, { keepUV = false } = {}) {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const geos = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(m);
    if (!keepUV) g.deleteAttribute('uv');
    const color = o.material?.color ? o.material.color.clone() : new THREE.Color('#ffffff');
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!g.attributes.normal) g.computeVertexNormals();
    geos.push(g);
  });
  return geos.length ? mergeGeometries(geos, false) : null;
}

// ------------------------------------------------------------------ rocks
export async function createRocks(scene, track) {
  const gltf = await loadGLB('./assets/rocks.glb');
  const variants = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) variants.push(o);
  });
  variants.sort((a, b) => a.name.localeCompare(b.name));

  const mat = toonMaterial({
    vertexColors: true,
    // the cel circuit tints its boulders to the same cool/cream cliff family so
    // the flat pass does not leave warm sandstone pebbles on a cel bank
    color: C(track.def.style === 'cel' ? '#e9f2ff' : '#d99a72'),
    flatShading: true,
    ramp: RAMP_ROCK,
  });

  const rng = mulberry32(track.def.seed * 101 + 7);
  const placements = variants.map(() => []);
  const colliders = [];
  const gateTs = track.checkpointTs(4).concat([track.finishT, track.startT]);
  const rampDefs = track.rampDefs || [];

  const nearGate = (t) => gateTs.some((g) => Math.abs(track.deltaT(g, t)) < 0.016);
  // a boulder under the lip or landing zone of a jump deck would make the landing unreadable
  const nearRamp = (t) => rampDefs.some((r) => {
    const dt = track.deltaT(r.t, t);
    if (r.mega) return dt > -0.025 && dt < 0.055;
    return Math.abs(dt) < 0.035;
  });

  // channel obstacles: alternating sides. Narrow gorges force the rock to hug
  // the bank so a full-width lane always remains; wide basins may leave a
  // mid-channel island with lanes on both sides.
  const MIN_LANE = 5.4;
  const obstacleCount = 16;
  for (let i = 0; i < obstacleCount; i++) {
    let t = 0.05 + rng() * 0.90;
    let guard = 0;
    while ((nearGate(t) || nearRamp(t)) && guard++ < 40) t = 0.05 + rng() * 0.90;
    const side = i % 2 === 0 ? 1 : -1;
    const hw = track.halfWidthAt(t);
    const vi = i % variants.length;
    const baseR = variants[vi].geometry.boundingSphere
      ? variants[vi].geometry.boundingSphere.radius
      : 1.4;
    let s = 1.0 + rng() * 1.1;
    let r = baseR * s * 0.52;
    // shrink in the narrowest gorges so a lane survives
    const maxR = Math.max(0.55, (hw - MIN_LANE - 1.0) / 2);
    if (r > maxR) {
      s *= maxR / r;
      r = maxR;
    }
    let lateral;
    if (hw > 2 * r + MIN_LANE + 6) {
      // wide water: island, lanes on both sides
      lateral = side * THREE.MathUtils.clamp((0.15 + rng() * 0.35) * hw, 1.4, hw - r - MIN_LANE);
    } else {
      // Narrow: hug the bank. The collision circle reaches `r_col + boat radius`
      // past the rock centre, so a rock parked at hw - r - 0.75 leaves only
      // ~0.8 m either side of the centreline and a boat holding the line clips
      // it every lap. Push it to the wall instead: the visible mass still reads
      // as a boulder jutting into the gorge, but the lane through the middle
      // stays wide enough to drive.
      lateral = side * Math.max(0.9, hw - r - 0.18 - rng() * 0.25);
    }
    const p = track.pointAt(t).addScaledVector(track.frameAt(t).right, lateral);
    placements[vi].push({ p, s, rot: rng() * Math.PI * 2 });
    // collision radius: the visible half-width, but never so large that it
    // closes the centre of the channel
    const laneHalf = Math.max(0.7, hw - 3.0 - 1.1);
    colliders.push({
      x: p.x, z: p.z, y: p.y,
      r: Math.min(Math.max(0.8, r * 0.82), Math.max(0.8, Math.abs(lateral) + laneHalf - 1.1)),
      cooldown: 0,
    });
  }

  // Pick out the waterline with dark, half-submerged ledges. Keep their
  // innermost point outside the racing channel; no new collision shapes.
  const banks = shorelines.get(track);
  if (banks) {
    const scatter = mulberry32(track.def.seed * 197);
    for (const side of [-1, 1]) {
      for (let m = 0; m < track.totalArc; m += 7 + scatter() * 12) {
        const t = m / track.totalArc;
        if (nearGate(t)) continue;
        const f = track.frameAt(t);
        const edge = banks[side][Math.floor(t * track.samples)];
        const radius = 0.85 + scatter() * 1.4;
        const vi = Math.floor(scatter() * variants.length);
        const geometry = variants[vi].geometry;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        const p = f.p.clone().addScaledVector(f.right, side * Math.max(f.halfWidth + radius, edge + radius * 0.28));
        p.y += 0.25;
        placements[vi].push({ p, s: radius / geometry.boundingSphere.radius, rot: scatter() * Math.PI * 2 });
      }
    }
  }

  // decorative rocks along the banks on every lap segment
  for (let i = 0; i < 54; i++) {
    const t = 0.03 + rng() * 0.94;
    const side = rng() < 0.5 ? -1 : 1;
    const f = track.frameAt(t);
    const off = f.halfWidth + 0.75 + rng() * 1.6;
    const p = f.p.clone().addScaledVector(f.right, side * off);
    const vi = Math.floor(rng() * variants.length);
    // sink them so the visible half is the rounded top, not a floating slab
    placements[vi].push({ p, s: 0.7 + rng() * 1.4, rot: rng() * Math.PI * 2, sink: 0.5 + rng() * 0.7 });
  }

  // Stagger small outcrops beside tight cuts. Reusing bank instances gives
  // foreground parallax without adding a draw call or a new collision hazard.
  if (track.def.style !== 'cel' && USE_ROCK_DETAIL) {
    const bankRng = mulberry32(track.def.seed * 53);
    for (let m = 3; m < track.totalArc; m += 6 + 6 * bankRng()) {
      const t = m / track.totalArc;
      const f = track.frameAt(t);
      if (f.halfWidth > track.def.width.base * 0.42 || nearRamp(t) || nearGate(t)) continue;
      const side = bankRng() > 0.5 ? 1 : -1;
      const size = 0.52 + bankRng() * 0.58;
      for (let j = 0; j < 2; j++) {
        const vi = Math.floor(bankRng() * variants.length);
        const geo = variants[vi].geometry;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const radius = size * (j ? 0.57 : 1);
        const p = f.p.clone().addScaledVector(f.right, side * (f.halfWidth + radius));
        p.addScaledVector(f.tan, j * size * 1.05);
        p.y += f.slope * j * size * 1.05 + 0.14;
        placements[vi].push({ p, s: radius / geo.boundingSphere.radius, rot: bankRng() * Math.PI * 2 });
      }
    }
  }

  // soft contact shadows under the in-channel rocks
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(32, 32, 3, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 });
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, colliders.length);
  const sdummy = new THREE.Object3D();
  colliders.forEach((c, i) => {
    sdummy.position.set(c.x, c.y + 0.03, c.z);
    sdummy.rotation.set(-Math.PI / 2, 0, 0);
    sdummy.scale.setScalar(c.r * 3.4);
    sdummy.updateMatrix();
    shadows.setMatrixAt(i, sdummy.matrix);
  });
  shadows.instanceMatrix.needsUpdate = true;
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  scene.add(shadows);

  const meshes = [];
  variants.forEach((src, vi) => {
    const list = placements[vi];
    if (!list.length) return;
    const geo = src.geometry.clone();
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.name = `Rocks_${vi}`;
    const dummy = new THREE.Object3D();
    list.forEach((it, i) => {
      dummy.position.copy(it.p);
      dummy.position.y = it.p.y - 0.22 - (it.sink || 0);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.setScalar(it.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  });

  return { meshes, colliders };
}

// ------------------------------------------------------------------ plants
export async function createPlants(scene, track) {
  const gltf = await loadGLB('./assets/plants.glb');
  const roots = {};
  gltf.scene.children.forEach((c) => {
    roots[c.name] = c;
  });

  const rng = mulberry32(track.def.seed * 211 + 13);
  const made = [];
  const banks = shorelines.get(track);
  const specs = [
    { name: 'Palm', count: 64, rim: true },
    { name: 'FernBush', count: 220, rim: false },
    { name: 'FlowerBush', count: 190, rim: false },
  ];
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / (2 * track.widths.length);

  for (const spec of specs) {
    const root = roots[spec.name];
    if (!root) continue;
    const geo = bakeGeometry(root);
    if (!geo) continue;
    const mat = toonMaterial({
      vertexColors: true,
      ramp: RAMP_SOFT,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    mat.userData.uTime = { value: 0 };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = mat.userData.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 iPos = vec3(0.0);
          #endif
          float sway = sin(uTime * 1.55 + iPos.x * 0.33 + iPos.z * 0.21);
          transformed.x += sway * max(0.0, transformed.y) * 0.028;
          transformed.z += cos(uTime * 1.15 + iPos.x * 0.19) * max(0.0, transformed.y) * 0.014;
        `);
    };
    mat.customProgramCacheKey = () => 'foliage-sway';
    const mesh = new THREE.InstancedMesh(geo, mat, spec.count);
    mesh.name = `Plants_${spec.name}`;
    const dummy = new THREE.Object3D();
    const flowerTints = ['#fffadf', '#ffbddb', '#ffdae8', '#f9ebd9'].map((h) => C(h));
    const leafTints = ['#e6ebbf', '#d3dd9e', '#c9d8b0', '#ffe1a9'].map((h) => C(h));
    let placed = 0;
    let guard = 0;
    while (placed < spec.count && guard++ < spec.count * 8) {
      const t = 0.02 + rng() * 0.94;
      const side = rng() < 0.5 ? -1 : 1;
      const f = track.frameAt(t);
      const narrowK = THREE.MathUtils.clamp(avgHalf / Math.max(4, f.halfWidth), 0.8, 1.6);
      let off, y;
      if (spec.rim) {
        if (rng() < 0.55) {
          off = f.halfWidth + 0.55 + rng() * 0.85;
          y = f.p.y + 0.02;
        } else {
          // palms sit on the first big ledge (row 3, about 7 m up), not high on
          // the face: on the face they read as trees growing out of a cliff.
          const p = wallProfile(t, side, 2, narrowK, track.def.style === 'cel');
          off = f.halfWidth + p.off * 0.92;
          y = f.p.y + p.y - 0.6;
        }
      } else {
        const edge = banks ? banks[side][Math.floor(t * track.samples)] : f.halfWidth + 1.25;
        off = Math.max(f.halfWidth, edge - 0.42) + rng() * 0.36;
        y = f.p.y + 0.04;
      }
      dummy.position.copy(f.p).addScaledVector(f.right, side * off).setY(y);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = (spec.rim ? 0.85 : 0.8) + rng() * 0.7;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      const tintArr = spec.name === 'FlowerBush' ? flowerTints : leafTints;
      mesh.setColorAt(placed, tintArr[Math.floor(rng() * tintArr.length)]);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    scene.add(mesh);
    made.push(mesh);
  }
  return made;
}

// ------------------------------------------------------------------ launch ramps
// Floating timber kickers. Three parts: a trestle of dark pilings under the
// deck, the plank deck itself, and a pair of orange marker posts at the lip so
// a driver at speed can read the jump before it arrives.
export function createRamps(scene, track) {
  const group = new THREE.Group();
  group.name = 'Ramps';
  const ramps = track.ramps();
  if (!ramps.length) return { group, ramps: [] };

  const plankTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8a6a44';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 18; i++) {
      const y = (i / 18) * 256;
      const tone = 30 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${128 + tone}, ${97 + tone * 0.72}, ${62 + tone * 0.5})`;
      ctx.fillRect(0, y + 1, 256, 256 / 18 - 2);
      // grain
      for (let k = 0; k < 26; k++) {
        ctx.strokeStyle = `rgba(58,38,22,${0.05 + Math.random() * 0.10})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const gy = y + Math.random() * (256 / 18);
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(80, gy + (Math.random() - 0.5) * 4, 170, gy + (Math.random() - 0.5) * 4, 256, gy + (Math.random() - 0.5) * 3);
        ctx.stroke();
      }
      // seam between planks
      ctx.fillStyle = 'rgba(40,26,14,0.55)';
      ctx.fillRect(0, y + 256 / 18 - 1.5, 256, 1.5);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();

  // hazard chevrons painted over the planks at the lip
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 256; deckCanvas.height = 256;
  {
    const ctx = deckCanvas.getContext('2d');
    ctx.fillStyle = '#8a6a44';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 18; i++) {
      const y = (i / 18) * 256;
      const tone = 30 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${128 + tone}, ${97 + tone * 0.72}, ${62 + tone * 0.5})`;
      ctx.fillRect(0, y + 1, 256, 256 / 18 - 2);
      ctx.fillStyle = 'rgba(40,26,14,0.5)';
      ctx.fillRect(0, y + 256 / 18 - 1.5, 256, 1.5);
    }
    ctx.save();
    ctx.globalAlpha = 0.95;
    for (let i = 0; i < 3; i++) {
      const y = 14 + i * 24;
      ctx.fillStyle = i % 2 === 0 ? '#e8703a' : '#f4f4f0';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y + 26);
      ctx.lineTo(256, y);
      ctx.lineTo(256, y + 11);
      ctx.lineTo(128, y + 37);
      ctx.lineTo(0, y + 11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  const deckTex = new THREE.CanvasTexture(deckCanvas);
  deckTex.colorSpace = THREE.SRGBColorSpace;
  deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;

  // waterfall mega-ramp chute texture: bright aqua cascade + glowing gold chevrons
  const megaCanvas = document.createElement('canvas');
  megaCanvas.width = 256; megaCanvas.height = 256;
  {
    const ctx = megaCanvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#1aa6c8');
    g.addColorStop(0.55, '#3fd8e8');
    g.addColorStop(1, '#c8fbff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // white foam rails along both edges
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillRect(0, 0, 22, 256);
    ctx.fillRect(234, 0, 22, 256);
    // bold glowing gold + white launch chevrons
    for (let i = 0; i < 4; i++) {
      const y = 24 + i * 54;
      ctx.fillStyle = i % 2 === 0 ? '#ffd23f' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(28, y + 26);
      ctx.lineTo(128, y);
      ctx.lineTo(228, y + 26);
      ctx.lineTo(228, y + 40);
      ctx.lineTo(128, y + 14);
      ctx.lineTo(28, y + 40);
      ctx.closePath();
      ctx.fill();
    }
  }
  const megaDeckTex = new THREE.CanvasTexture(megaCanvas);
  megaDeckTex.colorSpace = THREE.SRGBColorSpace;
  megaDeckTex.wrapS = megaDeckTex.wrapT = THREE.RepeatWrapping;

  const deckMat = toonMaterial({ map: deckTex, color: C('#c8b4ac'), side: THREE.DoubleSide, ramp: RAMP_SOFT });
  const megaDeckMat = toonMaterial({
    map: megaDeckTex, side: THREE.DoubleSide, ramp: RAMP_SOFT,
    emissive: C('#1ecbe1'), emissiveIntensity: 0.22,
  });
  const megaFoamMat = toonMaterial({
    color: C('#aef6ff'), emissive: C('#4ce0ff'), emissiveIntensity: 0.18,
    side: THREE.DoubleSide, ramp: RAMP_SOFT,
  });
  const megaGoldMat = toonMaterial({
    color: C('#ffd23f'), emissive: C('#ff9f1c'), emissiveIntensity: 0.28,
  });
  const timberMat = toonMaterial({ color: C('#4a3524'), flatShading: true, side: THREE.DoubleSide });
  const capMat = toonMaterial({
    color: C('#e8703a'), emissive: C('#7a2f10'), emissiveIntensity: 0.18, side: THREE.DoubleSide,
  });

  const built = [];
  ramps.forEach((r, idx) => {
    const g = new THREE.Group();
    g.name = r.mega ? `MegaRamp_${idx}` : `Ramp_${idx}`;
    g.position.copy(r.foot);
    g.rotation.y = r.yaw;

    // Match the actual riding surface across the beam. Flat, vertical cheeks
    // used to cut through the stern on a glancing approach.
    const segs = r.mega ? 18 : 14;
    const halfW = r.width * 0.5;
    const columns = 20;
    function crossSection(rows, material, place) {
      const geo = new THREE.PlaneGeometry(r.width, 1, columns, rows);
      const { position, uv } = geo.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = (uv.getX(i) - 0.5) * r.width;
        const k = uv.getY(i);
        const [y, z] = place(x, k);
        position.setXYZ(i, x, y, z);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      g.add(mesh);
    }
    crossSection(segs, r.mega ? megaDeckMat : deckMat,
      (x, k) => [rampHeight(r, k, x), k * r.length]);
    crossSection(1, r.mega ? megaFoamMat : timberMat,
      (x, k) => [k ? rampHeight(r, 1, x) : -1.55, r.length]);

    // kerb along both edges of the running surface
    const kerbMat = r.mega ? megaGoldMat : timberMat;
    for (const side of [-1, 1]) {
      const kp = [];
      const kuv = [];
      const kidx = [];
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const z = k * r.length;
        const inner = halfW * 0.9;
        kp.push(side * halfW, 0.06, z, side * inner, rampHeight(r, k, inner) + 0.06, z);
        kuv.push(0, k, 1, k);
        if (i > 0) {
          const a = (i - 1) * 2;
          if (side === 1) kidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          else kidx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const kg = new THREE.BufferGeometry();
      kg.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3));
      kg.setAttribute('uv', new THREE.Float32BufferAttribute(kuv, 2));
      kg.setIndex(kidx);
      kg.computeVertexNormals();
      g.add(new THREE.Mesh(kg, kerbMat));
    }

    // trestle: two rows of pilings down to the riverbed
    const pileGeo = new THREE.CylinderGeometry(0.13, 0.16, 1, 7);
    for (let i = 1; i < segs; i += 3) {
      const k = i / segs;
      const z = k * r.length;
      const support = halfW * 0.74;
      const top = rampHeight(r, k, support);
      const depth = Math.max(1.4, top + 1.6);
      for (const side of [-1, 1]) {
        const pile = new THREE.Mesh(pileGeo, timberMat);
        pile.position.set(side * support, top - depth * 0.5, z);
        pile.scale.set(1, depth, 1);
        pile.castShadow = false;
        g.add(pile);
      }
      // cross brace
      const brace = new THREE.Mesh(new THREE.BoxGeometry(support * 2, 0.12, 0.12), timberMat);
      brace.position.set(0, top - 0.55, z);
      g.add(brace);
    }

    if (r.mega) {
      // Twin waterfall beacon towers + glowing turquoise crystal caps at the launch lip
      const towerGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.2 + r.rise, 8);
      const crystalGeo = new THREE.OctahedronGeometry(0.65, 0);
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(towerGeo, megaGoldMat);
        tower.position.set(side * (halfW + 0.15), r.rise * 0.5 + 1.4, r.length - 0.2);
        g.add(tower);
        const crystal = new THREE.Mesh(crystalGeo, megaFoamMat);
        crystal.position.set(side * (halfW + 0.15), r.rise + 3.4, r.length - 0.2);
        g.add(crystal);
      }
    } else {
      // lip markers: two orange posts and a low rail across the take-off edge
      const postGeo = new THREE.CylinderGeometry(0.07, 0.08, 1.15, 8);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, capMat);
        post.position.set(side * (halfW - 0.1), rampHeight(r, 1, halfW - 0.1) + 0.45, r.length - 0.1);
        g.add(post);
      }
      crossSection(1, capMat, (x, k) => {
        const z = r.length - 0.16 + k * 0.14;
        return [rampHeight(r, z / r.length, x) + 0.027, z];
      });
    }

    // Batch the deck, kerbs and supports by material.
    mergeStaticMeshes(g);
    group.add(g);
    built.push({ def: r, group: g });
  });

  scene.add(group);
  return { group, ramps: built };
}

// ------------------------------------------------------------------ gates
function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const cell = 32;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f4f4f0' : '#1d3557';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createGates(scene, track, count = 8) {
  const gates = [];
  const buoyGeo = new THREE.CylinderGeometry(0.42, 0.5, 1.25, 12);
  const whiteBand = new THREE.CylinderGeometry(0.44, 0.46, 0.3, 12);
  const poleGeo = new THREE.CylinderGeometry(0.10, 0.12, 5.4, 8);
  const orange = toonMaterial({
    color: C('#f47b3f'),
    emissive: C('#e8703a'), emissiveIntensity: 0.10,
  });
  const lampMat = toonMaterial({
    color: C('#ffb066'),
    emissive: C('#ff8a3c'), emissiveIntensity: 0.45,
  });
  const lampGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const white = toonMaterial({ color: C('#fdf7e8') });
  const navy = toonMaterial({ color: C(PALETTE.navy) });
  const bannerOrange = toonMaterial({
    color: C('#f47b3f'), emissive: C('#7a2f10'), emissiveIntensity: 0.35, side: THREE.DoubleSide,
  });

  const ts = track.checkpointTs(count);
  ts.forEach((t, i) => {
    const f = track.frameAt(t);
    const g = new THREE.Group();
    g.name = `Gate_${i}`;
    g.position.copy(f.p);
    g.rotation.y = Math.atan2(f.tan.x, f.tan.z);
    const span = f.halfWidth - 0.8;

    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(poleGeo, navy);
      pole.position.set(side * span, 2.7, 0);
      g.add(pole);
      const buoy = new THREE.Mesh(buoyGeo, orange);
      buoy.position.set(side * span, 0.1, 0);
      g.add(buoy);
      const band = new THREE.Mesh(whiteBand, white);
      band.position.set(side * span, 0.35, 0);
      g.add(band);
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(side * span, 5.45, 0);
      g.add(lamp);
    }

    const banner = new THREE.Mesh(new THREE.PlaneGeometry(span * 2, 0.75, 12, 1), bannerOrange);
    banner.position.set(0, 5.25, 0);
    g.add(banner);

    // pennants
    const penGeo = new THREE.ConeGeometry(0.22, 0.55, 3);
    for (let k = 1; k < 8; k++) {
      const pen = new THREE.Mesh(penGeo, k % 2 ? white : orange);
      pen.rotation.x = Math.PI;
      pen.rotation.y = Math.PI / 2;
      pen.position.set(-span + (k / 8) * span * 2, 4.55, 0);
      g.add(pen);
    }

    // 16 little meshes -> one per material (navy / orange / white / lamp),
    // with only the animating banner left separate
    mergeStaticMeshes(g, [banner]);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    gates.push({
      index: i,
      t,
      isFinish: false,
      group: g,
      banner,
      point: f.p.clone(),
      tangent: f.tan.clone(),
      right: f.right.clone(),
      halfWidth: f.halfWidth,
      pulse: 0,
      lampMat,
      buoyMat: orange,
    });
  });
  return gates;
}

export function createStartGate(scene, track) {
  const t = track.finishT;
  const f = track.frameAt(t);
  const g = new THREE.Group();
  g.name = 'StartGate';
  g.position.copy(f.p);
  g.rotation.y = Math.atan2(f.tan.x, f.tan.z);
  const mat = toonMaterial({ color: C(PALETTE.navy) });
  const orange = toonMaterial({ color: C('#f47b3f') });
  const span = f.halfWidth - 0.8;
  const checkTex = checkerTexture();
  checkTex.repeat.set(Math.max(3, Math.round(span * 0.45)), 1);
  const checkMat = toonMaterial({
    map: checkTex, side: THREE.DoubleSide,
    emissive: C('#ffffff'), emissiveIntensity: 0.06,
  });
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.2, 6.6, 10);
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, mat);
    pole.position.set(side * span, 3.3, 0);
    g.add(pole);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), orange);
    cap.position.set(side * span, 6.7, 0);
    g.add(cap);
  }
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(span * 2 + 0.4, 1.35, 16, 1), checkMat);
  banner.position.set(0, 5.9, 0);
  g.add(banner);
  // line on the water
  const lineTex = checkerTexture();
  lineTex.repeat.set(10, 1);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(span * 2, 1.6),
    new THREE.MeshBasicMaterial({ map: lineTex, transparent: true, opacity: 0.6, depthWrite: false })
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.05, 0);
  line.renderOrder = 1;
  g.add(line);
  // 6 static parts -> navy / orange merged, banner + water line stay separate
  mergeStaticMeshes(g, [banner, line]);
  g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = o !== line; } });
  scene.add(g);
  return g;
}

// ------------------------------------------------------------------ lighting
export function createLighting(scene, renderer) {
  scene.background = new THREE.Color('#b7e2f4');
  scene.fog = new THREE.Fog(new THREE.Color('#bfe3f2'), 170, 640);
  // Sky fill carries the gorge: the slot is tall enough that direct sun only
  // touches the rim, so the ambient has to hold the colour up.
  const hemi = new THREE.HemisphereLight(0xd8f0fb, 0xa97a58, 1.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe9c6, 2.75);
  sun.userData.sunDir = new THREE.Vector3(0.55, 0.72, -0.42).normalize();
  sun.position.copy(sun.userData.sunDir).multiplyScalar(170);
  sun.castShadow = USE_SHADOWS;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70;
  sc.near = 20; sc.far = 320;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.07;
  sun.target.position.set(0, 0, 0);
  scene.add(sun.target);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xb6ddf2, 0.72);
  fill.position.set(60, 40, -80);
  scene.add(fill);
  // Second bounce: the wall facing away from the sun reads near-black with only
  // one fill. A weak cool light from the opposite side keeps that face coloured
  // and reads as skylight bouncing off the water.
  const bounce = new THREE.DirectionalLight(0x9fd4e8, 0.46);
  bounce.position.set(90, 30, 70);
  scene.add(bounce);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.shadowMap.enabled = USE_SHADOWS;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return { sun, hemi, fill, bounce };
}
