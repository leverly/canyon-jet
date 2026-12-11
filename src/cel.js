import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// ------------------------------------------------------------------ cel look
// One circuit ships with a different render path from the painted-sandstone
// build: INKWELL RUSH declares `style: 'cel'` in track.js, and everything in
// this module only runs for that circuit. The other four circuits are the
// reference-matched look and must stay pixel-comparable, so nothing here is
// allowed to run unless the track asks for it (?cel=1 also forces it on for
// previewing; ?cel=0 forces it off).
//
// The look is three layers riding on the existing toon materials:
//   1. flat paint — luminance snapped to a handful of hard bands;
//   2. manga halftone — screen-space dots filling the shadow side;
//   3. ink lines — a Sobel over the scene depth buffer traces every
//      silhouette, plus a luminance-gradient term for internal edges, so the
//      cliff strata read as drawn panels. A radial speed-line field fades in
//      with hull speed.
// The pass runs immediately after RenderPass, before any other fullscreen
// pass, because that is the only point in the chain where the composer's
// colour target still holds the scene depth attachment.

export function isCelTrack(def) {
  const forced = new URLSearchParams(location.search).get('cel');
  if (forced === '1') return true;
  if (forced === '0') return false;
  return !!def && def.style === 'cel';
}

// A flat, high-key cel slate: two-tone cyan sky, near-white sun, saturated
// water and a hard key so the shadow side is dark enough for the halftone to
// have something to fill. Deliberately NOT the day preset — this circuit is
// allowed to look like a different show.
export const CEL_PRESET = {
  sky: {
    zenith: '#2f7fe0', horizon: '#a9e6ff', cloud: '#ffffff',
    sunColor: '#fff6c2', sunDir: [0.42, 0.66, -0.62], cloudiness: 0.75,
    night: 0, sunPower: 3.2, glow: 0.05, stars: 0,
  },
  light: {
    sunColor: '#fff2d2', sunIntensity: 3.05,
    hemiSky: '#d2f0ff', hemiGround: '#7d5344', hemi: 1.18, fill: 0.30, bounce: 0.20,
    fog: '#c3eaff', near: 150, far: 700,
    // no tone mapping on this circuit: the pass applies this exposure, then
    // encodes to display space itself, so the bands it snaps are the bands the
    // player sees
    exposure: 0.92,
  },
  water: {
    shallow: '#a9f3e3', mid: '#33c6c2', deep: '#1a7fb4', foam: '#ffffff',
    reflect: '#eaffff', rain: 0,
  },
};

export function applyCelLook({ sky, lighting, water, scene, bloom, clouds }) {
  const p = CEL_PRESET;
  const su = sky && sky.material && sky.material.uniforms;
  if (su) {
    su.uZenith.value.set(p.sky.zenith);
    su.uHorizon.value.set(p.sky.horizon);
    su.uCloud.value.set(p.sky.cloud);
    su.uSunColor.value.set(p.sky.sunColor);
    su.uSunDir.value.set(...p.sky.sunDir).normalize();
    if (su.uCloudiness) su.uCloudiness.value = p.sky.cloudiness;
    if (su.uSunPower) su.uSunPower.value = p.sky.sunPower;
    if (su.uGlow) su.uGlow.value = p.sky.glow;
  }
  const { hemi, sun, fill, bounce } = lighting;
  sun.color.set(p.light.sunColor);
  sun.intensity = p.light.sunIntensity;
  hemi.color.set(p.light.hemiSky);
  hemi.groundColor.set(p.light.hemiGround);
  hemi.intensity = p.light.hemi;
  if (fill) fill.intensity = p.light.fill;
  if (bounce) bounce.intensity = p.light.bounce;
  scene.fog.color.set(p.light.fog);
  scene.fog.near = p.light.near;
  scene.fog.far = p.light.far;
  scene.background.set(p.sky.horizon);

  const wu = water && water.mesh && water.mesh.material.uniforms;
  if (wu) {
    wu.uShallow.value.set(p.water.shallow);
    wu.uMid.value.set(p.water.mid);
    wu.uDeep.value.set(p.water.deep);
    wu.uFoam.value.set(p.water.foam);
    if (wu.uReflectTint) wu.uReflectTint.value.set(p.water.reflect);
    if (wu.uRain) wu.uRain.value = 0;
    wu.uFogColor.value.set(p.light.fog);
    wu.uFogNear.value = p.light.near;
    wu.uFogFar.value = p.light.far;
  }
  if (bloom) bloom.strength = 0;
  // The sprite cumulus are soft photo blobs; against the flat sky plate they
  // read as smudges, so keep the geometry and pull them almost out of frame.
  if (clouds) {
    clouds.children.forEach((sp) => { sp.material.opacity = 0.14; });
  }
}

// ------------------------------------------------------------------ the pass
const CelShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uNear: { value: 0.1 },
    uFar: { value: 1400 },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uExposure: { value: 1 },
    uBands: { value: 4.0 },
    uInk: { value: 1.0 },
    uTone: { value: 0.55 },
    uVignette: { value: 0.26 },
    uGrain: { value: 0.006 },
    uInkColor: { value: new THREE.Color('#12161c') },
    uToneColor: { value: new THREE.Color('#15506b') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth;
    uniform vec2 uRes;
    uniform float uNear, uFar, uTime, uSpeed, uExposure;
    uniform float uBands, uInk, uTone, uVignette, uGrain;
    uniform vec3 uInkColor, uToneColor;
    varying vec2 vUv;

    float hash(vec2 p) {
      vec2 q = fract(p * vec2(127.1, 311.7));
      q += dot(q, q + 34.23);
      return fract(q.x * q.y);
    }
    float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

    // window depth -> distance from the eye
    float linDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
    }
    float depthAt(vec2 uv) { return linDepth(texture2D(tDepth, uv).x); }

    void main() {
      // ---------- 0. tone map + display encode
      // The scene renders into a linear composer target, where three.js never
      // applies tone mapping or the sRGB transfer. Doing both here keeps the
      // circuit on the same response curve as the painted build, so the
      // posterise step below is snapping the tones the player actually sees.
      vec3 hdr = texture2D(tDiffuse, vUv).rgb * uExposure;
      vec3 x = max(hdr, vec3(0.0));
      x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
      vec3 col = pow(clamp(x, 0.0, 1.0), vec3(0.45454545));

      // ---------- 1. flat paint: snap luminance to hard bands
      float l = luma(col);
      float band = floor(clamp(l, 0.0, 0.9999) * uBands) / uBands + 0.5 / uBands;
      col *= mix(1.0, band / max(l, 1e-4), 0.82);
      // a whisker of extra chroma so the flat areas stay saturated
      float l2 = luma(col);
      col = mix(vec3(l2), col, 1.12);

      // ---------- 2. halftone in the shadow side
      vec2 sp = vUv * uRes;
      float rot = 0.70710678;
      vec2 rp = mat2(rot, -rot, rot, rot) * sp / 5.5;
      vec2 cell = fract(rp) - 0.5;
      float shade = 1.0 - smoothstep(0.14, 0.52, l2);
      float dots = smoothstep(0.46, 0.30, length(cell)) * shade * uTone;
      col = mix(col, uToneColor, dots * 0.7);

      // ---------- 3. ink lines
      vec2 px = 1.0 / uRes;
      float dC = depthAt(vUv);
      vec2 e = px * (1.0 + dC * 0.01);
      float dl = depthAt(vUv - vec2(e.x, 0.0));
      float dr = depthAt(vUv + vec2(e.x, 0.0));
      float du = depthAt(vUv - vec2(0.0, e.y));
      float dd = depthAt(vUv + vec2(0.0, e.y));
      float gx = dr - dl, gy = dd - du;
      float dEdge = length(vec2(gx, gy)) / max(1.0, min(min(dl, dr), min(du, dd)));
      // the depth ink aliases into noise in the far field, so fade it out there
      float farFade = 1.0 - smoothstep(220.0, 620.0, dC);
      float ink = smoothstep(0.020, 0.075, dEdge) * farFade;

      float ll = luma(texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb);
      float rr = luma(texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb);
      float uu = luma(texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb);
      float dn = luma(texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb);
      float cEdge = length(vec2(rr - ll, dn - uu));

      // A big flat facet has no 1-pixel gradient anywhere inside it, so the
      // 1px sketch above misses the plate boundaries on a wall seen up close —
      // that is what left the near cliff in the first capture as one blank
      // purple slab. Sample further out as well; a wide flat panel then gets
      // its own outline where the neighbouring panel's tone differs.
      float r2 = 3.0;
      float l2a = luma(texture2D(tDiffuse, vUv - px * r2).rgb);
      float l2b = luma(texture2D(tDiffuse, vUv + px * r2).rgb);
      float l2c = luma(texture2D(tDiffuse, vUv - vec2(0.0, px.y * r2)).rgb);
      float l2d = luma(texture2D(tDiffuse, vUv + vec2(0.0, px.y * r2)).rgb);
      float wideEdge = length(vec2(l2b - l2a, l2d - l2c));
      float r3 = 9.0;
      float l3a = luma(texture2D(tDiffuse, vUv - px * r3).rgb);
      float l3b = luma(texture2D(tDiffuse, vUv + px * r3).rgb);
      float l3c = luma(texture2D(tDiffuse, vUv - vec2(0.0, px.y * r3)).rgb);
      float l3d = luma(texture2D(tDiffuse, vUv + vec2(0.0, px.y * r3)).rgb);
      float widerEdge = length(vec2(l3b - l3a, l3d - l3c));

      // Scale gate. A painted contour separates two large shapes, so the tone
      // step is still there 16 px either side. A spray droplet, a foam speck or
      // a thin current streak is only a few pixels across: by 16 px it has
      // already returned to open water on both sides, so it scores nothing and
      // never gets its own black ring. This is what finally stopped the wake
      // plume from stippling the river with ink dots.
      float r4 = 16.0;
      float l4a = luma(texture2D(tDiffuse, vUv - px * r4).rgb);
      float l4b = luma(texture2D(tDiffuse, vUv + px * r4).rgb);
      float l4c = luma(texture2D(tDiffuse, vUv - vec2(0.0, px.y * r4)).rgb);
      float l4d = luma(texture2D(tDiffuse, vUv + vec2(0.0, px.y * r4)).rgb);
      float scaleEdge = length(vec2(l4b - l4a, l4d - l4c));
      float scaleGate = smoothstep(0.030, 0.105, scaleEdge);

      // A drawn contour survives at every scale; a spray droplet or a dither
      // speck does not. Requiring the 9 px taps to step about as hard as the
      // 1 px ones rejects blobs a few pixels wide and keeps real plate
      // boundaries, which read the same at any distance.
      float persist = widerEdge / max(wideEdge, 1e-4);
      float contour = smoothstep(0.26, 0.62, persist) * scaleGate;

      // White spray and foam are left as empty paper in ink animation: they are
      // painted, not outlined, so a droplet never gets its own black ring. Any
      // bright, low-contrast pixel belongs to that family; the rock, the hull
      // and the props all sit well below this cut and keep their linework.
      float brightness = luma(col);
      float sprayPaper = smoothstep(0.62, 0.86, brightness)
                       * (1.0 - smoothstep(0.30, 0.62, wideEdge));
      float inkMask = (1.0 - sprayPaper);

      // only where the surface is near the eye: in the distance these wide
      // taps straddle unrelated objects and would draw ghost outlines
      float nearW = 1.0 - smoothstep(30.0, 130.0, dC);
      ink = max(ink, smoothstep(0.055, 0.130, wideEdge) * 0.72 * nearW * contour);
      ink = max(ink, smoothstep(0.070, 0.160, widerEdge) * 0.50 * nearW * scaleGate);

      // Fine ink only where the 3 px neighbourhood also steps. Water and foam
      // are dithered noise fields: a 1 px luminance spike there is texture, not
      // a drawn contour, and without this gate the cel pass stippled the whole
      // river with black specks.
      float fineGate = smoothstep(0.018, 0.075, wideEdge) * contour;
      ink = max(ink, smoothstep(0.070, 0.170, cEdge) * 0.8 * farFade * fineGate);
      ink = clamp(ink * uInk * inkMask, 0.0, 1.0);
      col = mix(col, uInkColor, ink * 0.92);

      // ---------- 4. speed lines (集中线)
      vec2 c = vUv - 0.5;
      c.x *= uRes.x / uRes.y;
      float r = length(c);
      float ang = atan(c.y, c.x) / 6.2831853 + 0.5;
      float bin = floor(ang * 300.0);
      // two slots so the streaks are not a perfect picket fence, and a slow
      // flicker so they read as drawn lines rather than a static mask
      float s1 = step(0.90, hash(vec2(bin, 3.0)));
      float s2 = step(0.965, hash(vec2(bin, 11.0)));
      float flick = 0.72 + 0.28 * hash(vec2(bin, floor(uTime * 9.0)));
      float bandR = smoothstep(0.26, 0.55, r);
      float lines = max(s1, s2 * 0.7) * bandR * flick * clamp(uSpeed, 0.0, 1.0);
      col = mix(col, vec3(1.0), lines * 0.5);

      // ---------- 5. vignette + a touch of print grain
      vec2 d = vUv - 0.5;
      float vig = smoothstep(1.08, 0.30, dot(d, d) * 1.75);
      col *= mix(1.0, vig, uVignette);
      float g = hash(vUv * uRes + uTime * 61.7);
      col += (g - 0.5) * uGrain;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export class CelPass extends Pass {
  constructor(width, height) {
    super();
    this.needsSwap = true;
    this.uniforms = THREE.UniformsUtils.clone(CelShader.uniforms);
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: CelShader.vertexShader,
      fragmentShader: CelShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.setSize(width, height);
  }

  setSize(width, height) {
    this.uniforms.uRes.value.set(width, height);
  }

  render(renderer, writeBuffer, readBuffer) {
    // The depth attachment is what the ink layer traces. Composer targets are
    // plain colour buffers by default, so main.js attaches one to both before
    // this pass can run; without it the ink fades out instead of crashing.
    const depth = readBuffer.depthTexture;
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tDepth.value = depth || readBuffer.texture;
    this.uniforms.uInk.value = depth ? 1.0 : 0.0;

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}
