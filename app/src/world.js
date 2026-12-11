import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './track.js';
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
        vDir = normalize(position);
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
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.62));

        float sun = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sun, 900.0) * uSunPower;
        col += uSunColor * pow(sun, 26.0) * uGlow;

        vec2 uv = d.xz / (d.y + 0.16) * 0.85;
        uv += vec2(uTime * 0.0035, uTime * 0.0018);
        float base = fbm(uv * 1.25);
        float detail = fbm(uv * 4.2 + 7.0);
        float density = smoothstep(0.62, 0.80, base * 0.78 + detail * 0.32) * uCloudiness;
        density *= smoothstep(0.01, 0.14, d.y) * smoothstep(0.98, 0.38, d.y);
        vec2 toSun = normalize(uSunDir.xz + vec2(0.001)) * 0.14;
        float lit = smoothstep(0.38, 0.86, fbm((uv + toSun) * 1.25));
        vec3 cloudCol = mix(uCloud * (0.38 + 0.22 * (1.0 - uNight)), uCloud * 1.06, lit);
        col = mix(col, cloudCol, density * 0.92);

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
export function createWater(track) {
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
    const hw = track.widthAt(t) * 0.5 + 0.9;
    const y = c.y - 0.1;
    const l = c.clone().addScaledVector(r, -hw);
    const rr = c.clone().addScaledVector(r, hw);
    pos.push(l.x, y, l.z, rr.x, y, rr.z);
    const along = i === stations ? track.totalArc : track.arc[s];
    uv.push(0, along / 34, 1, along / 34);
    const n = THREE.MathUtils.clamp((avgHalf - hw) / (avgHalf * 0.34), 0, 1);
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
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: C(PALETTE.waterShallow) },
      uMid: { value: C(PALETTE.waterMid) },
      uDeep: { value: C(PALETTE.waterDeep) },
      uFoam: { value: C(PALETTE.foam) },
      uBoat: { value: new THREE.Vector2(0, 0) },
      uBoatDir: { value: new THREE.Vector2(0, 1) },
      uWake: { value: 0 },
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
    },    vertexShader: /* glsl */ `
      attribute float aNarrow;
      attribute vec3 aBiomeTint;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vFogDepth;
      varying float vNarrow;
      varying vec3 vBiomeTint;
      void main() {
        vUv = uv;
        vNarrow = aNarrow;
        vBiomeTint = aBiomeTint;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uWake, uRain, uRapids;
      uniform vec3 uShallow, uMid, uDeep, uFoam;
      uniform vec2 uBoat, uBoatDir;
      uniform vec3 uFogColor, uReflectTint;
      uniform float uFogNear, uFogFar;
      uniform samplerCube uEnv;
      uniform sampler2D uWaterTex, uFoamTex;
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

        float d = distance(vWorld.xz, uBoat);
        // stern-trailing foam: a narrow V behind the boat, broken up by noise
        vec2 toFrag = vWorld.xz - uBoat;
        float behind = -dot(toFrag, uBoatDir);
        float side = abs(dot(toFrag, vec2(uBoatDir.y, -uBoatDir.x)));
        float spread = 1.6 + max(0.0, behind) * 0.22;
        float wake = smoothstep(0.4, -3.5, behind) * smoothstep(spread, spread * 0.25, side)
                   * smoothstep(14.0, 1.5, d) * uWake;
        wake *= smoothstep(0.35, 0.85, noise(vWorld.xz * 2.4 + vec2(uTime * 2.1, -uTime * 1.3)));
        foam = clamp(foam + wake * 0.5, 0.0, 0.85);
        float foamTex = texture2D(uFoamTex, vWorld.xz * 0.045 + vec2(-uTime * 0.01, uTime * 0.02)).a;
        foam = clamp(foam + foamTex * 0.15 * uPaintMix, 0.0, 0.95);
        col = mix(col, uFoam, foam);

        // One band of sky reflection on the far water instead of a Fresnel
        // slope: in cel terms the distance reads as a flat sheet of reflected
        // sky, and the near water keeps its painted colour.
        vec3 V = normalize(cameraPosition - vWorld);
        float grazing = 1.0 - clamp(dot(V, vec3(0.0, 1.0, 0.0)), 0.0, 1.0);
        float skyBand = grazing > 0.72 ? 1.0 : 0.0;
        if (skyBand > 0.5) {
          vec3 refl = textureCube(uEnv, reflect(-V, vec3(0.0, 1.0, 0.0))).rgb * uReflectTint;
          col = mix(col, refl, 0.10);
        }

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
  const debugMode = new URLSearchParams(location.search).get('water');
  if (debugMode === 'basic') mesh.material = new THREE.MeshBasicMaterial({ color: C('#2f8fa3'), side: THREE.DoubleSide });
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return {
    mesh,
    update(t, boatPos, wake, boatDir) {
      mat.uniforms.uTime.value = t;
      if (boatPos) mat.uniforms.uBoat.value.set(boatPos.x, boatPos.z);
      if (boatDir) mat.uniforms.uBoatDir.value.set(boatDir.x, boatDir.z);
      mat.uniforms.uWake.value = THREE.MathUtils.lerp(mat.uniforms.uWake.value, wake, 0.05);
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
  // 2D sampling of a 3D field, used only where a flat lookup is enough
  float rnoise2(vec2 p) { return rnoise(vec3(p, 0.0)); }
`;

function rockMaterial(extra = {}) {
  const smooth = extra.smooth === true;
  const cel = extra.cel === true;
  const opts = { ...extra };
  delete opts.smooth;
  delete opts.cel;
  // Cel-shaded rock: hard lit/shade steps instead of a smooth PBR falloff. The
  // vertex colours already carry the strata; the toon ramp turns each slab into
  // two or three flat tones, which is the cartoon look. No env map is sampled
  // by MeshToonMaterial, so the sky can never glare off the cliff.
  // The cel circuit skips the grime/bump shader below entirely: its paint is
  // meant to be flat plane colours that the post pass snaps and inks, and a
  // noise field under the posteriser just makes muddy patches of one tone.
  if (!USE_ROCK_DETAIL || cel) {
    return toonMaterial({
      vertexColors: true, ramp: RAMP_ROCK, flatShading: !smooth, ...opts,
    });
  }
  const mat = toonMaterial({
    vertexColors: true,
    ramp: RAMP_ROCK,
    flatShading: !smooth,
    ...opts,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWet;\nvarying vec3 vRockPos;\nvarying float vWet;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRockPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #ifdef USE_INSTANCING
          vWet = smoothstep(3.4, 0.2, transformed.y);
        #else
          vWet = aWet;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + ROCK_NOISE_GLSL + '\nvarying float vWet;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Detail is multiplicative only — a rock face may only get DARKER from
        // its layer colour. Every previous additive term (seam highlights,
        // "lift shadow" multiplier) pushed sunlit slabs past the tone curve,
        // which is exactly what made the canyon glow.
        // Cartoon pass: the strata are now the main read, so the fine grime
        // (midgrain, grain, hairlines) is dialled back and the long vertical
        // runnels keep only a soft hand. Bedding layers stay crisp.
        float blotch = rnoise(vRockPos * vec3(0.055, 0.075, 0.055));
        float midgrain = rnoise(vRockPos * 0.42);
        float grain = rnoise(vRockPos * 1.7);
        float bedding = 0.5 + 0.5 * sin(vRockPos.y * 2.15 + rnoise2(vRockPos.xz * 0.09) * 5.0);
        // gentle broad variation, never above 1.0
        diffuseColor.rgb *= 0.86 + 0.10 * blotch + 0.04 * bedding;
        // grain fades with distance so it does not shimmer in the far field
        float dCam = distance(vRockPos, cameraPosition);
        float near = smoothstep(90.0, 6.0, dCam);
        float mg = smoothstep(0.30, 0.72, midgrain) * near;
        float fg = smoothstep(0.34, 0.78, grain) * near;
        diffuseColor.rgb *= 1.0 - mg * 0.16 - fg * 0.08;
        // Erosion streaks: the sandstone face is cut by long, near-vertical
        // runnels of dark rock. Sampled from a direction that barely changes
        // with height so the streaks stay vertical on every face orientation.
        float runnel = rnoise(vec3(vRockPos.x * 0.55 + vRockPos.z * 0.55, 2.1, vRockPos.y * 0.05));
        float runnel2 = rnoise(vec3(vRockPos.x * 1.9 + vRockPos.z * 1.9, 8.4, vRockPos.y * 0.11));
        float r1 = smoothstep(0.52, 0.70, runnel) * smoothstep(0.36, 0.62, runnel2);
        diffuseColor.rgb *= 1.0 - r1 * 0.22;
        float r2 = smoothstep(0.70, 0.88, runnel) + smoothstep(0.78, 0.92, runnel2) * 0.5;
        diffuseColor.rgb *= 1.0 - r2 * 0.16;
        // Bedding seams: short, dark, staggered along the face rather than one
        // continuous sine stripe. They are the strongest line on the cliff, so
        // they stay near-black like an inked band.
        float seamPhase = vRockPos.y * 2.4 + rnoise2(vRockPos.xz * 0.07) * 6.0;
        float seam = pow(max(0.0, sin(seamPhase)), 22.0)
                   * smoothstep(0.35, 0.75, rnoise2(vRockPos.xz * 0.33));
        diffuseColor.rgb *= 1.0 - seam * 0.52;
        // Additional thin, darker hairline cracks on the near faces.
        float hair = smoothstep(0.80, 0.88, rnoise(vec3(vRockPos.x * 2.6 + vRockPos.z * 2.6, vRockPos.y * 0.08, 5.7)));
        diffuseColor.rgb *= 1.0 - hair * 0.10 * near;
        // waterline: wet rock is darker and slightly warmer, not shiny
        float wet = vWet;
        diffuseColor.rgb *= mix(1.0, 0.7, wet * 0.70);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.82, 0.76), smoothstep(0.65, 1.0, blotch) * 0.2);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // A real 3D gradient perturbed onto the face's tangent plane. Sampling
        // only the xz plane (as the old shader did) stretched the bump into long
        // horizontal smears on every vertical cliff face; the gradient works at
        // any orientation.
        float nearF = smoothstep(110.0, 8.0, distance(vRockPos, cameraPosition));
        vec3 gp = vRockPos * 0.62;
        float e = 0.06;
        vec3 grad = vec3(
          rnoise(gp + vec3(e, 0.0, 0.0)) - rnoise(gp - vec3(e, 0.0, 0.0)),
          rnoise(gp + vec3(0.0, e, 0.0)) - rnoise(gp - vec3(0.0, e, 0.0)),
          rnoise(gp + vec3(0.0, 0.0, e)) - rnoise(gp - vec3(0.0, 0.0, e))
        );
        vec3 gp2 = vRockPos * 2.4;
        vec3 grad2 = vec3(
          rnoise(gp2 + vec3(e, 0.0, 0.0)) - rnoise(gp2 - vec3(e, 0.0, 0.0)),
          rnoise(gp2 + vec3(0.0, e, 0.0)) - rnoise(gp2 - vec3(0.0, e, 0.0)),
          rnoise(gp2 + vec3(0.0, 0.0, e)) - rnoise(gp2 - vec3(0.0, 0.0, e))
        );
        // bedding relief: each seam is a small ledge, so its normal tips
        // alternately in and out. Without this the seams are only painted
        // darkness; with it the light catches the ledge and the wall reads as
        // stacked stone.
        float seamN = cos(vRockPos.y * 2.4 + rnoise2(vRockPos.xz * 0.07) * 6.0);
        vec3 seamBump = vec3(0.0, seamN * 0.55 * nearF, 0.0);
        vec3 perturb = (grad - normal * dot(grad, normal)) * 0.42
                     + (grad2 - normal * dot(grad2, normal)) * 0.28 * nearF
                     + seamBump;
        normal = normalize(normal - perturb);
      `);
  };
  mat.customProgramCacheKey = () => 'rock-v4';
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

export function wallProfile(t, side, rowIndex, narrowK = 1) {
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
  return { off: row.off * jitter, y };
}

export function createCanyonWalls(track) {
  const positions = [];
  const colors = [];
  const indices = [];
  const wet = [];
  let base = 0;
  // Facet size: ~3 m quads. 2 m quads turned the gorge into a scatter of
  // small triangles up close; 3 m slabs read as stone.
  const step = 3;
  const stations = Math.floor(track.samples / step);
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length;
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
  const STRATA_SETS = [
    new THREE.Color('#f0b47c'), // pale gold sandstone
    new THREE.Color('#d2694a'), // terracotta
    new THREE.Color('#c07a72'), // dusty rose
  ];

  const hexRows = (arr) => arr.map((h) => new THREE.Color(h));
  const BIOME_ROWS = {
    coral: hexRows(['#5a2f2a', '#8a4436', '#e0694f', '#ff9a73', '#f07c5c', '#ffc59a', '#e5735f', '#ffb184', '#f28a62', '#a24d3c']),
    oasis: hexRows(['#3c3526', '#6b5a3a', '#d9a86a', '#f2d29a', '#c9a066', '#f6e0b0', '#d8b47c', '#f1d7a1', '#c39b62', '#7b6a44']),
    crystal: hexRows(['#262d48', '#3f4a74', '#7a7fc4', '#a7b2ee', '#8a8fd6', '#c6cff7', '#9c9be0', '#b9c3f4', '#8790d2', '#4b5590']),
    sunset: hexRows(['#4d2a1d', '#7f3f22', '#f0a23e', '#ffcf6a', '#e88d3a', '#ffe093', '#d9704a', '#ffc05e', '#ea9a46', '#8f4a28']),
  };
  const MOSS = new THREE.Color('#5fc46a');
  const VEIN = new THREE.Color('#5ff1e0');
  const _tmpA = new THREE.Color();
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

  for (const side of [-1, 1]) {
    const start = base;
    for (let i = 0; i <= stations; i++) {
      const s = i === stations ? 0 : i * step;
      const t = s / track.samples;
      const c = track.pts[s];
      const r = track.rights[s];
      const hw = track.halfWidthAt(t);
      const narrowK = THREE.MathUtils.clamp(avgHalf / Math.max(4, hw), 0.8, 1.6);
      for (let row = 0; row < WALL_ROWS.length; row++) {
        const p = wallProfile(t, side, row, narrowK);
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
        const lat = hw + p.off + ledge * 0.55 + along
                  + facet * (0.55 + row * 0.08)
                  + facet2 * (0.30 + row * 0.16)
                  + facet3 * 0.10 + facetW * 0.75 + facetW2 * 0.22;
        const x = c.x + r.x * side * lat;
        const z = c.z + r.z * side * lat;
        const y = c.y + p.y + psum(a, [[7, 0.7, row * 2.1 + side], [13, 0.4, side * 1.5]]) * 0.7
                + facetY * (0.85 + row * 0.42) + facet3 * 0.22 * (0.4 + row * 0.1)
                + facetW * 0.42 + facetW2 * 0.12;
        positions.push(x, y, z);
        wet.push(THREE.MathUtils.clamp((3.4 - (y - c.y)) / 3.6, 0, 1));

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
        col.lerp(
          STRATA_SETS[strataMix < 0.38 ? 1 : strataMix < 0.62 ? 2 : 0],
          0.42
        );
        // Four themed biomes around the lap: each one repaints the strata so a
        // single circuit passes coral sandstone, mossy oasis cliffs, cool
        // crystal slate and golden sunset rock instead of one brown tube.
        const bw = biomeW[i];
        const bc = BIOME_ROWS.coral[row], bo = BIOME_ROWS.oasis[row];
        const bx = BIOME_ROWS.crystal[row], bs = BIOME_ROWS.sunset[row];
        const biomeCol = _tmpA.setRGB(
          bc.r * bw.coral + bo.r * bw.oasis + bx.r * bw.crystal + bs.r * bw.sunset,
          bc.g * bw.coral + bo.g * bw.oasis + bx.g * bw.crystal + bs.g * bw.sunset,
          bc.b * bw.coral + bo.b * bw.oasis + bx.b * bw.crystal + bs.b * bw.sunset
        );
        col.lerp(biomeCol, 0.72);
        // oasis moss caps the ledge rows; crystal slate gets veins of teal
        if (row >= 3 && row % 2 === 1 && bw.oasis > 0.05) {
          const moss = vn(x * 0.21 + 4.4, z * 0.21 + row * 1.7);
          if (moss > 0.42) col.lerp(MOSS, bw.oasis * 0.75);
        }
        if (bw.crystal > 0.05) {
          const vein = vn(x * 0.4 + 9.1, (y - c.y) * 0.5 + z * 0.4);
          if (vein > 0.74) col.lerp(VEIN, bw.crystal * 0.6);
        }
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
  geo.setAttribute('aWet', new THREE.Float32BufferAttribute(wet, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Smooth shading on the walls: flat per-triangle normals turned every
  // 3 m quad into a visible shard up close. The surface detail comes from the
  // rock shader (runnels, seams, normal relief), not from the facet count.
  // The cel circuit is the exception — its planes ARE the look, so it keeps
  // hard flat facets and skips the grime shader entirely.
  const mat = rockMaterial({ side: THREE.DoubleSide, smooth: !isCel, cel: isCel });
  // Per-quad tones: the wall's colour is snapped into flat painted bands so
  // the smooth surface still reads as cartoon strata rather than cloth.
  const wallGeo = posterizeFacets(geo, isCel ? 4 : 6);
  const mesh = new THREE.Mesh(wallGeo, mat);
  mesh.name = 'CanyonWalls';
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
    const h = 30 + rng() * 45;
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
    const mesaHues = ['#d97b66', '#9a8cc2', '#e09e68', '#c27b8a'];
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
  const specs = [
    { name: 'Palm', count: 64, rim: true },
    { name: 'FernBush', count: 220, rim: false },
    { name: 'FlowerBush', count: 190, rim: false },
  ];
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length;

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
    const flowerTints = ['#ffffff', '#ff82c4', '#ffd15c', '#ff8559', '#c98aff', '#7ae8ff'].map((h) => C(h));
    const leafTints = ['#ffffff', '#d8ff9e', '#a8f0c0', '#ffe99e'].map((h) => C(h));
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
          const p = wallProfile(t, side, 2, narrowK);
          off = f.halfWidth + p.off * 0.92;
          y = f.p.y + p.y - 0.6;
        }
      } else {
        off = f.halfWidth + 0.65 + rng() * 1.15;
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

  const deckMat = toonMaterial({ map: deckTex, side: THREE.DoubleSide, ramp: RAMP_SOFT });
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
  const timberMat = toonMaterial({ color: C('#4a3524'), flatShading: true });
  const capMat = toonMaterial({
    color: C('#e8703a'), emissive: C('#7a2f10'), emissiveIntensity: 0.18,
  });

  const built = [];
  ramps.forEach((r, idx) => {
    const g = new THREE.Group();
    g.name = r.mega ? `MegaRamp_${idx}` : `Ramp_${idx}`;
    g.position.copy(r.foot);
    g.rotation.y = r.yaw;

    // deck: a strip the boat rides, curving up to the lip
    const segs = r.mega ? 18 : 14;
    const exp = r.mega ? 1.42 : 1.35;
    const pos = [];
    const uv = [];
    const idxs = [];
    const halfW = r.width * 0.5;
    for (let i = 0; i <= segs; i++) {
      const k = i / segs;
      const z = k * r.length;
      const y = r.rise * Math.pow(k, exp);
      pos.push(-halfW, y, z, halfW, y, z);
      uv.push(0, k, 1, k);
      if (i > 0) {
        const a = (i - 1) * 2;
        idxs.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    deckGeo.setIndex(idxs);
    deckGeo.computeVertexNormals();
    const deck = new THREE.Mesh(deckGeo, r.mega ? megaDeckMat : deckMat);
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);

    // side cheeks: cascading foam curtains for waterfall mega-ramps, timber wedges for regular kickers
    const cheekMat = r.mega ? megaFoamMat : timberMat;
    for (const side of [-1, 1]) {
      const sp = [];
      const sidx = [];
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const z = k * r.length;
        const y = r.rise * Math.pow(k, exp);
        sp.push(side * halfW, y, z, side * halfW, -1.55, z);
        if (i > 0) {
          const a = (i - 1) * 2;
          sidx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      sg.setIndex(sidx);
      sg.computeVertexNormals();
      g.add(new THREE.Mesh(sg, cheekMat));
    }
    // kerb along both edges of the running surface
    const kerbMat = r.mega ? megaGoldMat : timberMat;
    for (const side of [-1, 1]) {
      const kp = [];
      const kuv = [];
      const kidx = [];
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const z = k * r.length;
        const y = r.rise * Math.pow(k, exp);
        kp.push(side * halfW, y + 0.12, z, side * (halfW - 0.28), y + 0.12, z);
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
      const top = r.rise * Math.pow(k, exp);
      const depth = Math.max(1.4, top + 1.6);
      for (const side of [-1, 1]) {
        const pile = new THREE.Mesh(pileGeo, timberMat);
        pile.position.set(side * (halfW - 0.22), top - depth * 0.5, z);
        pile.scale.set(1, depth, 1);
        pile.castShadow = false;
        g.add(pile);
      }
      // cross brace
      const brace = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 - 0.1, 0.12, 0.12), timberMat);
      brace.position.set(0, top - 0.55, z);
      g.add(brace);
    }

    if (r.mega) {
      // Twin waterfall beacon towers + glowing turquoise crystal caps at the launch lip
      const towerGeo = new THREE.CylinderGeometry(0.22, 0.34, 3.2, 8);
      const crystalGeo = new THREE.OctahedronGeometry(0.65, 0);
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(towerGeo, megaGoldMat);
        tower.position.set(side * (halfW + 0.15), r.rise + 1.4, r.length - 0.2);
        g.add(tower);
        const crystal = new THREE.Mesh(crystalGeo, megaFoamMat);
        crystal.position.set(side * (halfW + 0.15), r.rise + 3.4, r.length - 0.2);
        g.add(crystal);
      }
      // Lip foam waterfall cascade sheet pouring down the back of the mega-ramp
      const fallSheet = new THREE.Mesh(new THREE.PlaneGeometry(r.width + 0.4, r.rise + 1.2), megaFoamMat);
      fallSheet.position.set(0, (r.rise - 1.2) * 0.5, r.length + 0.08);
      g.add(fallSheet);
    } else {
      // lip markers: two orange posts and a low rail across the take-off edge
      const postGeo = new THREE.CylinderGeometry(0.07, 0.08, 1.15, 8);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, capMat);
        post.position.set(side * (halfW - 0.1), r.rise + 0.45, r.length - 0.1);
        g.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 - 0.1, 0.1, 0.1), capMat);
      rail.position.set(0, r.rise + 0.05, r.length - 0.1);
      g.add(rail);
    }

    // 23 static parts (deck, cheeks, kerbs, 5 piles, braces, posts, rail) collapse
    // into one mesh per material; the whole group is frustum-culled as a unit
    mergeStaticMeshes(g);
    g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; } });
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
  sun.position.set(-70, 110, 90);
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
