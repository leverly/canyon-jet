import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './track.js';
import { USE_SHADOWS, USE_ROCK_DETAIL } from './quality.js';

export const PALETTE = {
  skyZenith: '#3f7ec9',
  skyHorizon: '#8fc6ea',
  rockLit: '#c47c55',
  rockMid: '#9a513c',
  rockShadow: '#4a211b',
  rockWet: '#33201c',
  waterShallow: '#58ada4',
  waterMid: '#2f7f83',
  waterDeep: '#1b5065',
  foam: '#f4f4f0',
  boatOrange: '#cf5527',
  navy: '#1d3557',
  cream: '#f7eedc',
  foliage: '#65702d',
  foliageDark: '#2f3322',
  flower: '#cf6f9e',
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
      uZenith: { value: C('#3f7ec9') },
      uHorizon: { value: C('#8fc6ea') },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, -0.42).normalize() },
      uSunColor: { value: C('#ffe9c4') },
      uCloud: { value: C('#fff8ea') },
      uTime: { value: 0 },
      uCloudiness: { value: 1.0 },
      uNight: { value: 0 },
      uSunPower: { value: 5.0 },
      uGlow: { value: 0.26 },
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
        float density = smoothstep(0.55, 0.76, base * 0.78 + detail * 0.32) * uCloudiness;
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
  const idx = [];
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length / 2;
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
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aNarrow', new THREE.Float32BufferAttribute(narrow, 1));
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
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vFogDepth;
      varying float vNarrow;
      void main() {
        vUv = uv;
        vNarrow = aNarrow;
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
        vec3 col = mix(uDeep, uMid, smoothstep(0.0, 0.86, across));
        col = mix(col, uShallow, smoothstep(0.80, 1.0, across) * 0.9);

        float w = sin(vWorld.x * 0.35 + vWorld.z * 0.22 + uTime * 1.2)
                + sin(vWorld.x * 0.17 - vWorld.z * 0.40 + uTime * 0.9) * 0.7;
        col += w * 0.016;

        vec3 paint = texture2D(uWaterTex, vWorld.xz * 0.016 + vec2(uTime * 0.003, uTime * 0.005)).rgb;
        col = mix(col, paint * uPaintTint, uPaintMix);

        float sparkle = smoothstep(0.90, 1.0, noise(vWorld.xz * 1.7 + vec2(uTime * 0.3, -uTime * 0.45)));
        col += vec3(1.0, 0.98, 0.90) * sparkle * 0.14;

        float broad = noise(vWorld.xz * 0.11 + vec2(uTime * 0.05, -uTime * 0.12));
        col *= 0.94 + 0.12 * broad;

        float fine = noise(vWorld.xz * 0.55 + vec2(-uTime * 0.25, uTime * 0.2));
        float patches = 0.0;
        float bank = smoothstep(0.91, 1.0, across) * smoothstep(0.38, 0.76, noise(vWorld.xz * 0.7 + vec2(0.0, -uTime * 0.4)));
        float foam = clamp(patches + bank * 0.85, 0.0, 0.9);

        // narrow gorges and steep drops turn the water white
        float rapid = smoothstep(0.25, 0.95, vNarrow) * uRapids;
        rapid *= 0.55 + 0.45 * noise(vWorld.xz * 2.3 + vec2(-uTime * 0.9, uTime * 1.4));
        float rapidStreak = smoothstep(0.55, 0.95, noise(vWorld.xz * vec2(0.35, 3.4) + vec2(uTime * 0.6, -uTime * 1.2)));
        foam = clamp(foam + rapid * (0.45 + rapidStreak * 0.4), 0.0, 0.95);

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

        vec3 V = normalize(cameraPosition - vWorld);
        float nx = noise(vWorld.xz * 2.2 + vec2(uTime * 0.32, 0.0)) - noise(vWorld.xz * 2.2 + vec2(0.04 + uTime * 0.32, 0.0));
        float nz = noise(vWorld.xz * 2.2 + vec2(0.0, uTime * 0.28)) - noise(vWorld.xz * 2.2 + vec2(0.0, 0.04 + uTime * 0.28));
        vec3 N = normalize(vec3(nx * 0.55, 1.0, nz * 0.55));
        vec3 R = reflect(-V, N);
        vec3 refl = textureCube(uEnv, R).rgb * 0.5
                  + textureCube(uEnv, R + vec3(0.015, 0.0, 0.0)).rgb * 0.25
                  + textureCube(uEnv, R - vec3(0.015, 0.0, 0.0)).rgb * 0.25;
        float fres = pow(1.0 - clamp(dot(V, vec3(0.0, 1.0, 0.0)), 0.0, 1.0), 3.0);
        refl *= uReflectTint;
        col = mix(col, refl, clamp(0.03 + fres * 0.22, 0.0, 0.28));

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
  float rhash(vec2 p) {
    vec2 q = fract(p * vec2(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
  }
  float rnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rhash(i), rhash(i + vec2(1,0)), f.x),
               mix(rhash(i + vec2(0,1)), rhash(i + vec2(1,1)), f.x), f.y);
  }
`;

function rockMaterial(extra = {}) {
  if (!USE_ROCK_DETAIL) {
    return new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true, ...extra,
    });
  }
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
    ...extra,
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
        float rn = rnoise(vRockPos.xz * 0.085 + vRockPos.y * 0.04);
        float strata = sin(vRockPos.y * 1.45 + rn * 5.0);
        diffuseColor.rgb *= 0.70 + 0.36 * rn + 0.20 * strata;
        float crack = smoothstep(0.66, 0.80, rnoise(vec2(vRockPos.x * 2.6 + vRockPos.z * 2.6, vRockPos.y * 0.22)));
        diffuseColor.rgb *= 1.0 - crack * 0.38;
        float wet = vWet;
        diffuseColor.rgb *= mix(1.0, 0.62, wet * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.78, 0.74), smoothstep(0.65, 1.0, rn) * 0.35);
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float e = 0.4;
        float nx = rnoise((vRockPos + vec3(e, 0.0, 0.0)).xz * 0.45) - rnoise((vRockPos - vec3(e, 0.0, 0.0)).xz * 0.45);
        float nz = rnoise((vRockPos + vec3(0.0, 0.0, e)).xz * 0.45) - rnoise((vRockPos - vec3(0.0, 0.0, e)).xz * 0.45);
        normal = normalize(normal + vec3(nx, 0.0, nz) * 2.2);
      `);
  };
  mat.customProgramCacheKey = () => 'rock-v1';
  return mat;
}

// ------------------------------------------------------------------ canyon walls
const WALL_ROWS = [
  { off: 0.55, y: -6.0 },
  { off: 1.90, y: 0.3 },
  { off: 2.90, y: 3.5 },
  { off: 3.70, y: 6.8 },
  { off: 4.90, y: 10.2 },
  { off: 6.60, y: 13.8 },
  { off: 9.80, y: 20.0 },
  { off: 18.0, y: 27.0 },
];

// periodic sums of sines: t=0 and t=1 close the loop seamlessly
function psum(a, terms) {
  let v = 0;
  for (const [k, amp, ph] of terms) v += amp * Math.sin(a * k + ph);
  return v;
}

export function wallProfile(t, side, rowIndex, narrowK = 1) {
  const row = WALL_ROWS[rowIndex];
  const a = Math.PI * 2 * t;
  // narrower channel => walls squeeze in and tower higher
  const hf = (0.82 + 0.34 * psum(a, [[3, 1, side * 1.15 + 0.3], [5, 0.55, side * 2.7], [8, 0.3, 1.9]]) * 0.7) * (1 + (narrowK - 1) * 0.16);
  const jitter = 0.78 + 0.42 * (0.5 + 0.5 * psum(a, [[7, 1, rowIndex * 1.7 + side * 0.9], [13, 0.6, rowIndex * 2.3], [21, 0.35, side * 3.1]]));
  return { off: row.off * jitter, y: row.y * Math.max(0.55, hf) + psum(a, [[11, 1.1, rowIndex * 1.3], [17, 0.6, side * 2.2]]) };
}

export function createCanyonWalls(track) {
  const positions = [];
  const colors = [];
  const indices = [];
  const wet = [];
  let base = 0;
  const step = 2;
  const stations = Math.floor(track.samples / step);
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length;
  const rowColors = [PALETTE.rockWet, PALETTE.rockShadow, PALETTE.rockMid, PALETTE.rockShadow, PALETTE.rockMid, PALETTE.rockLit, PALETTE.rockMid, PALETTE.rockLit];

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
        const along = psum(a, [[23, 1, side * 0.8 + row * 0.6], [37, 0.5, row * 0.9 + side * 1.3]]) * (0.8 + row * 0.16);
        const x = c.x + r.x * side * (hw + p.off) + along * (row * 0.7);
        const z = c.z + r.z * side * (hw + p.off) + along * (row * 0.7);
        const y = c.y + p.y + psum(a, [[29, 0.7, row * 2.1 + side], [43, 0.4, side * 1.5]]) * 0.6;
        positions.push(x, y, z);
        wet.push(THREE.MathUtils.clamp((3.4 - (y - c.y)) / 3.6, 0, 1));

        const band = 0.5 + 0.5 * Math.sin(y * 0.95 + 6.2 * Math.sin(a * 2) + psum(a, [[31, 1.4, side * 2.4]]));
        const base = new THREE.Color(rowColors[row]);
        const alt = new THREE.Color(row % 2 === 0 ? PALETTE.rockMid : PALETTE.rockLit);
        const col = base.clone().lerp(alt, 0.12 + 0.26 * band);
        if (row >= 4) col.lerp(new THREE.Color(PALETTE.rockShadow), 0.10 + 0.20 * (0.5 + 0.5 * psum(a, [[9, 1, side + 0.4]])));
        const shade = 0.78 + 0.30 * (0.5 + 0.5 * psum(a, [[17, 1, row * 1.3 + side * 2.1], [27, 0.4, side * 0.7]]));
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
  const mat = rockMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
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

    const g = new THREE.ConeGeometry(rad, h, 5 + Math.floor(rng() * 3), 1);
    g.translate(0, h / 2 - 6, 0);
    g.rotateY(rng() * Math.PI);
    g.scale(1, 1, 0.7 + rng() * 0.5);
    g.translate(pos.x, f.p.y - 6, pos.z);
    const col = new THREE.Color(PALETTE.rockMid).lerp(new THREE.Color('#a9c6d6'), 0.28 + rng() * 0.22);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      arr[k * 3] = col.r;
      arr[k * 3 + 1] = col.g;
      arr[k * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geos.push(g);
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
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, fog: true })
  );
  mesh.name = 'Backdrop';
  return mesh;
}

// ------------------------------------------------------------------ glb helpers
function loadGLB(url) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, resolve, undefined, reject);
  });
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

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: C('#c78566'),
    roughness: 0.96,
    metalness: 0,
    flatShading: true,
  });

  const rng = mulberry32(track.def.seed * 101 + 7);
  const placements = variants.map(() => []);
  const colliders = [];
  const gateTs = track.checkpointTs(4).concat([track.finishT, track.startT]);

  const nearGate = (t) => gateTs.some((g) => Math.abs(track.deltaT(g, t)) < 0.016);

  // channel obstacles: alternating sides. Narrow gorges force the rock to hug
  // the bank so a full-width lane always remains; wide basins may leave a
  // mid-channel island with lanes on both sides.
  const MIN_LANE = 6.6;
  const obstacleCount = 22;
  for (let i = 0; i < obstacleCount; i++) {
    let t = 0.05 + rng() * 0.90;
    let guard = 0;
    while (nearGate(t) && guard++ < 24) t = 0.05 + rng() * 0.90;
    const side = i % 2 === 0 ? 1 : -1;
    const hw = track.halfWidthAt(t);
    const vi = i % variants.length;
    const baseR = variants[vi].geometry.boundingSphere
      ? variants[vi].geometry.boundingSphere.radius
      : 1.4;
    let s = 1.0 + rng() * 1.1;
    let r = baseR * s * 0.62;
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
      // narrow: hug the bank, keep the opposite lane open
      lateral = side * Math.max(0.9, hw - r - 0.75 - rng() * 0.4);
    }
    const p = track.pointAt(t).addScaledVector(track.frameAt(t).right, lateral);
    placements[vi].push({ p, s, rot: rng() * Math.PI * 2 });
    colliders.push({ x: p.x, z: p.z, y: p.y, r: Math.max(0.9, r * 0.82), cooldown: 0 });
  }

  // decorative rocks along the banks on every lap segment
  for (let i = 0; i < 34; i++) {
    const t = 0.03 + rng() * 0.94;
    const side = rng() < 0.5 ? -1 : 1;
    const f = track.frameAt(t);
    const off = f.halfWidth + 0.55 + rng() * 1.35;
    const p = f.p.clone().addScaledVector(f.right, side * off);
    const vi = Math.floor(rng() * variants.length);
    placements[vi].push({ p, s: 0.9 + rng() * 2.2, rot: rng() * Math.PI * 2 });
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
      dummy.position.y = it.p.y - 0.22;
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
    { name: 'Palm', count: 46, rim: true },
    { name: 'FernBush', count: 150, rim: false },
    { name: 'FlowerBush', count: 120, rim: false },
  ];
  const avgHalf = track.widths.reduce((a, b) => a + b, 0) / track.widths.length;

  for (const spec of specs) {
    const root = roots[spec.name];
    if (!root) continue;
    const geo = bakeGeometry(root);
    if (!geo) continue;
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0,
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
          off = f.halfWidth + 0.75 + rng() * 0.95;
          y = f.p.y + 0.02;
        } else {
          const p = wallProfile(t, side, 6, narrowK);
          off = f.halfWidth + p.off * 0.96;
          y = f.p.y + p.y - 1.6;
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
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    scene.add(mesh);
    made.push(mesh);
  }
  return made;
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
  const orange = new THREE.MeshStandardMaterial({
    color: C('#e8703a'), roughness: 0.55,
    emissive: C('#e8703a'), emissiveIntensity: 0.05,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: C('#ffb066'), roughness: 0.45,
    emissive: C('#ff8a3c'), emissiveIntensity: 0.15,
  });
  const lampGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const white = new THREE.MeshStandardMaterial({ color: C('#f4f4f0'), roughness: 0.5 });
  const navy = new THREE.MeshStandardMaterial({ color: C(PALETTE.navy), roughness: 0.55 });
  const bannerOrange = new THREE.MeshStandardMaterial({
    color: C('#e8703a'), roughness: 0.5, emissive: C('#7a2f10'), emissiveIntensity: 0.35, side: THREE.DoubleSide,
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

    g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; } });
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
  const mat = new THREE.MeshStandardMaterial({ color: C(PALETTE.navy), roughness: 0.55 });
  const orange = new THREE.MeshStandardMaterial({ color: C('#e8703a'), roughness: 0.5 });
  const span = f.halfWidth - 0.8;
  const checkTex = checkerTexture();
  checkTex.repeat.set(Math.max(3, Math.round(span * 0.45)), 1);
  const checkMat = new THREE.MeshStandardMaterial({
    map: checkTex, roughness: 0.5, side: THREE.DoubleSide,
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
  g.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = o !== line; } });
  scene.add(g);
  return g;
}

// ------------------------------------------------------------------ lighting
export function createLighting(scene, renderer) {
  scene.background = new THREE.Color('#6fb0dd');
  scene.fog = new THREE.Fog(new THREE.Color('#a7cfe4'), 190, 760);
  const hemi = new THREE.HemisphereLight(0xbde4f6, 0x7d4c3a, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.45);
  sun.position.set(90, 130, -70);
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
  const fill = new THREE.DirectionalLight(0x9fc9e8, 0.42);
  fill.position.set(-70, 50, 90);
  scene.add(fill);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.shadowMap.enabled = USE_SHADOWS;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return { sun, hemi, fill };
}
