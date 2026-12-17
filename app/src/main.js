import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Track, TRACK_DEFS, trackDefFromUrl } from './track.js';
import {
  createSky, createClouds, createWater, createCanyonWalls, createBackdrop,
  createRocks, createPlants, createGates, createStartGate, createLighting, createRamps,
} from './world.js';
import { Boat } from './boat.js';
import { Spray, Wake } from './effects.js';
import { AudioBus } from './audio.js';
import { Hud } from './hud.js';
import { Game, CHECKPOINTS } from './game.js';
import { Rivals } from './rivals.js';
import { Minimap } from './minimap.js';
import { WeatherFX, weatherFromUrl } from './weather.js';
import { PaintedEnv } from './painted.js';
import { QUALITY, DPR_CAP, USE_BLOOM, USE_SMAA } from './quality.js';
import { createEnvProps } from './env_props.js';
import { TrackGameplay } from './gameplay.js';
import { CelPass, isCelTrack, applyCelLook, CEL_PRESET } from './cel.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(window.devicePixelRatio || 1, DPR_CAP);
renderer.setPixelRatio(DPR);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 1400);

const hud = new Hud();
const audio = new AudioBus();
const keys = new Set();
let game = null;
let water = null;
let clouds = null;
let skyMesh = null;
let sun = null;
let composer = null;
let bloom = null;
let gradePass = null;
let smaa = null;
let weather = null;
let envProps = null;
let gameplay = null;
let celPass = null;
let celLook = false;
const clock = new THREE.Clock();
// Substeps are sized to the frame, never accumulated: `n` equal steps that add
// up to exactly this frame's dt. A fixed 1/120 accumulator produced 1, 2 or 3
// steps per 60 Hz frame (0.17 m, 0.33 m, 0.50 m of travel at racing speed), and
// that 3x frame-to-frame variation is what read as the boat stuttering.
const MAX_SUBSTEP = 1 / 120;
const MAX_SUBSTEPS = 7;

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1280, 720) },
    uVignette: { value: 0.4 },
    uGrain: { value: 0.012 },
    uAberration: { value: 0.0016 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uAberration;
    uniform vec2 uRes;
    varying vec2 vUv;

    vec3 grade(vec3 c) {
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // A little extra chroma over the flat cel colours. The previous grade
      // mixed towards luma (0.90) and read as grey-brown; this keeps the
      // sandstone reds and the turquoise water apart.
      c = mix(vec3(l), c, 1.08);
      c = mix(c * vec3(0.95, 1.02, 1.07), c, smoothstep(0.0, 0.38, l));
      c = mix(c, c * vec3(1.06, 1.0, 0.93), smoothstep(0.42, 1.2, l));
      return c;
    }

    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      float ca = uAberration * (0.35 + r2 * 2.2);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv - d * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv + d * ca).b;
      col = grade(col);
      float vig = 1.0 - smoothstep(0.30, 1.08, r2 * 1.75);
      col *= mix(1.0, vig, uVignette);
      float g = fract(sin(dot(vUv * uRes + uTime * 61.7, vec2(12.9898, 78.233))) * 43758.5453);
      col += (g - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

function buildComposer() {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(DPR);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (celLook) {
    // The cel pass ink-traces the scene depth buffer, so the composer's colour
    // targets need a real depth texture. Only attached on this circuit: the
    // four painted circuits keep the chain they shipped with, byte for byte.
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
      rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
      rt.depthTexture.format = THREE.DepthFormat;
      rt.depthTexture.type = THREE.UnsignedIntType;
    }
    // Cel circuit runs its own chain: no bloom, and the cel pass replaces the
    // whole grade + output tail (it tone maps and encodes itself). A second
    // grade pass here would double the vignette and block the ink.
    composer.addPass(new RenderPass(scene, camera));
    celPass = new CelPass(window.innerWidth * DPR, window.innerHeight * DPR);
    composer.addPass(celPass);
    gradePass = null;
    bloom = null;
    if (USE_SMAA) {
      smaa = new SMAAPass(window.innerWidth * DPR, window.innerHeight * DPR);
      composer.addPass(smaa);
    }
    return;
  }
  composer.addPass(new RenderPass(scene, camera));

  if (USE_BLOOM) {
    bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.08, 0.4, 1.0);
    // Do not spread a single invalid HDR sample through the blur pyramid.
    const highPass = bloom.materialHighPassFilter;
    highPass.fragmentShader = highPass.fragmentShader.replace(
      'float v = luminance( texel.xyz );',
      `if (any(isnan(texel)) || any(isinf(texel))) { gl_FragColor = vec4(0.0); return; }
       float v = luminance( texel.xyz );`
    );
    composer.addPass(bloom);
  }

  gradePass = new ShaderPass(GradeShader);
  gradePass.uniforms.uRes.value.set(window.innerWidth, window.innerHeight);
  composer.addPass(gradePass);

  composer.addPass(new OutputPass());

  if (USE_SMAA) {
    smaa = new SMAAPass(window.innerWidth * DPR, window.innerHeight * DPR);
    composer.addPass(smaa);
  }
}

function setProgress(pct, text) {
  hud.setLoading(pct, text);
}

async function boot() {
  setProgress(6, 'reading the river');
  const trackDef = trackDefFromUrl();
  const track = new Track(trackDef);
  celLook = isCelTrack(trackDef);
  document.querySelector('.load-title').textContent = track.name;
  document.querySelector('.load-sub').textContent = celLook
    ? '正在铺设赛璐珞墨线赛道…'
    : '正在搭建环形峡谷赛道…';
  if (celLook) document.body.classList.add('cel-mode');

  setProgress(13, 'sky, light and haze');
  const sky = createSky(scene);
  skyMesh = sky;
  clouds = createClouds(scene);
  const lighting = createLighting(scene, renderer);
  sun = lighting.sun;

  // No PMREM environment: nothing samples an env map now that every material
  // is MeshToonMaterial (the old gelcoat IBL was the hull glare). Dropping the
  // generator also removes a full sky re-render and a 1 MB float cubemap.

  setProgress(22, 'painting the matte layers');
  const painted = new PaintedEnv({ scene, camera, track });
  await painted.load();
  painted.build();

  setProgress(26, 'carving the canyon');
  scene.add(createCanyonWalls(track, painted.textures.sandstone));
  scene.add(createBackdrop(track));

  setProgress(40, 'filling the channel');
  water = createWater(track, painted.textures.whitewater);
  scene.add(water.mesh);
  createStartGate(scene, track);

  setProgress(54, 'hanging the gates');
  const gates = createGates(scene, track, CHECKPOINTS);

  setProgress(66, 'loading the jetboat');
  const boat = new Boat(scene, track);
  await boat.load();

  setProgress(78, 'placing rocks');
  const rocks = await createRocks(scene, track);
  createRamps(scene, track);

  setProgress(88, 'planting the banks');
  const plantMeshes = await createPlants(scene, track);

  setProgress(91, 'sculpting arches, waterfalls & power-ups');
  envProps = createEnvProps(scene, track);
  gameplay = new TrackGameplay(scene, track);

  const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.4, 1100, cubeRT);
  const startP = track.frameAt(track.startT).p;
  cubeCam.position.set(startP.x, startP.y + 1.7, startP.z);
  scene.add(cubeCam);

  const spray = new Spray(scene, 520);
  const wake = new Wake(scene, 52);
  boat.reset();

  setProgress(94, 'grinding the rival liveries');
  const rivals = new Rivals({ scene, track, colliders: rocks.colliders, pads: gameplay.turboPads });
  const minimap = new Minimap(track);

  game = new Game({
    scene, camera, renderer, track, boat, gates, spray, wake, audio, hud,
    colliders: rocks.colliders, sun, rivals, minimap, gameplay,
  });
  game.showTitle();
  if (celLook) {
    document.querySelector('.title-card h1').innerHTML = 'INKWELL<br/><span>RUSH</span>';
    document.querySelector('.title-card .eyebrow').textContent = '赛璐珞特别赛　 /　 6 BOATS　 3 LAPS';

  }

  buildComposer();

  water.mesh.material.uniforms.uWaterTex.value = painted.textures.water || water.mesh.material.uniforms.uWaterTex.value;
  water.mesh.material.uniforms.uFoamTex.value = painted.textures.foam || water.mesh.material.uniforms.uFoamTex.value;

  weather = new WeatherFX({
    scene, camera, renderer, sky: skyMesh, water, lighting, gates, boat, audio, bloom, gradePass, clouds, painted,
  });
  weather.apply(celLook ? 'day' : weatherFromUrl());
  if (envProps) envProps.setNight(!celLook && weatherFromUrl() === 'night');
  boat.gripMul = weather.gripMul;
  if (celLook) {
    // The cel circuit owns its palette outright: the pass tone-maps and snaps
    // what this rig lights, so it must not inherit the painted day preset.
    applyCelLook({ sky: skyMesh, lighting, water, scene, bloom, clouds });
    celPass.uniforms.uExposure.value = CEL_PRESET.light.exposure;
    // Weather presets are a painted-build feature; on this circuit they would
    // silently do nothing, so say so instead of leaving dead buttons.
    document.querySelectorAll('[data-w]').forEach((b) => {
      b.disabled = true;
      b.classList.toggle('active', b.dataset.w === 'day');
      b.title = '赛璐珞赛道固定为白天';
    });
  }

  // capture environment reflections after the weather has set sky and lights
  water.mesh.visible = false;
  cubeCam.update(renderer, scene);
  water.mesh.visible = true;
  water.mesh.material.uniforms.uEnv.value = cubeRT.texture;

  setProgress(100, 'ready');
  setTimeout(() => hud.hideLoading(), 260);

  window.__game = {
    game, boat, scene, camera, renderer, composer, track, water, sun, sky: skyMesh, quality: QUALITY, plants: plantMeshes, weather, painted, rivals, minimap, envProps, gameplay,
    cel: celLook,
    celPass,
    snapshot: () => game.snapshot(),
    recover: (kind = 'manual') => game.recoverToTrack(kind),
    aimPoint: (d) => game.aimPoint(d),
    camMode: (i) => (typeof i === 'number' ? game.setCamera(i) : game.cycleCamera()),
    step: (seconds) => {
      const n = Math.max(1, Math.round(seconds * 120));
      for (let i = 0; i < n; i++) game.update(1 / 120, performance.now() / 1000 + i / 120);
    },
    key: (code, down) => {
      if (down) keys.add(code); else keys.delete(code);
      pushInput();
    },
    matte: (on = true) => {
      const env = [];
      scene.children.forEach((o) => {
        if (o === boat.root || o.isLight || o.isCamera) return;
        env.push(o);
        o.visible = !on;
      });
      if (on) {
        scene.background = painted.textures.matte;
        painted.textures.matte.colorSpace = THREE.SRGBColorSpace;
      } else {
        scene.background = new THREE.Color('#6fb0dd');
      }
      return { hidden: env.length, on };
    },
    boatScreenBox: () => {
      // hull extents only: excludes the swim ladder/platform and arch that
      // project far outside the reference boat's visible mass
      const pts = [];
      const corners = [];
      for (const x of [-2.8, 3.05]) for (const y of [0.0, 1.55]) for (const z of [-1.16, 1.16]) {
        corners.push(new THREE.Vector3(x, y, z));
      }
      for (const c of corners) {
        const w = game.boat.pivot.localToWorld(c.clone());
        pts.push(w.project(camera));
      }
      const xs = pts.map((p) => (p.x * 0.5 + 0.5));
      const ys = pts.map((p) => (-p.y * 0.5 + 0.5));
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      return { cx: (x0 + x1) / 2, w: x1 - x0, bottom: y1, top: y0 };
    },
    photo: (opts = {}) => {
      const fwdOf = (fr) => fr.tan.clone();
      const t = opts.t ?? 0.42;
      const f = track.frameAt(t);
      const b = game.boat;
      b.pos.copy(f.p).addScaledVector(f.right, opts.lateral ?? 0);
      b.prevPos.copy(b.pos);
      b.heading = Math.atan2(f.tan.x, f.tan.z) + (opts.headingOffset ?? 0.06);
      b.trackHint = Math.round(t * track.samples);
      b.vel.copy(fwdOf(f)).multiplyScalar(opts.speed ?? 24);
      game.photoMode = true;
      game.photoCam = true;
      game.mode = 'running';
      game.countdownT = 0;
      game.timeLeft = game.raceTime;
      game.score = 24850;
      game.gates.forEach((g) => { g.group.visible = false; });
      const sg = scene.getObjectByName('StartGate');
      if (sg) sg.visible = false;
      if (rivals) rivals.setVisible(false);
      game.hud.hideTitle();
      game.hud.show();
      if (minimap) minimap.show(false);
      game.hud.setCountdown(null);
      game.hud.setScore(24850);
      game.hud.setTime(game.raceTime);
      b.input.throttle = 1;
      b.input.steer = 0;
      game.snapCamera();
      return { t, heading: b.heading };
    },
    ready: true,
  };
  window.__boot = { ready: true };
  if (new URLSearchParams(location.search).get('view') === 'ref') {
    setTimeout(openRef, 400);
  }
  console.log('[sandstone] ready', {
    colliders: rocks.colliders.length,
    gates: gates.length,
    boatSize: boat.size,
    trackLength: Math.round(track.totalArc),
  });
}

const refViewer = document.getElementById('ref-viewer');

function openRef() {
  refViewer.classList.remove('hidden');
  if (game) game.pause();
}
function closeRef() {
  refViewer.classList.add('hidden');
  if (game && game.mode === 'paused') game.resume();
}
document.getElementById('ref-btn').addEventListener('click', () => { audio.unlock(); openRef(); });
document.getElementById('ref-close').addEventListener('click', closeRef);
refViewer.addEventListener('click', (e) => { if (e.target === refViewer) closeRef(); });

function steerAxis() {
  // +1 = turn left on screen, -1 = turn right. The chase camera looks along +Z,
  // so screen-right corresponds to world -X.
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return (left ? 1 : 0) - (right ? 1 : 0);
}

function boostHeld() {
  return keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');
}

function throttleHeld() {
  return keys.has('KeyW') || keys.has('ArrowUp');
}

function brakeHeld() {
  return keys.has('KeyS') || keys.has('ArrowDown');
}

function pushInput() {
  if (!game) return;
  game.boat.input.throttle = throttleHeld() ? 1 : 0;
  game.boat.input.brake = brakeHeld() ? 1 : 0;
  game.boat.input.steer = steerAxis();
  game.boat.input.boost = boostHeld();
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(code);
  audio.unlock();

  if (code === 'Enter') {
    if (!game) return;
    if (game.mode === 'title') game.begin();
    else if (game.mode === 'finished') game.restartRun();
  }
  // R resets the hull onto the track centreline and keeps the run. It used to
  // double as Shift+R = full restart, but Shift is the boost key, so a player
  // boosting when they crashed restarted the whole race by accident.
  if (code === 'KeyR' && game && game.mode !== 'title') {
    if (game.mode === 'finished') game.restartRun();
    else {
      game.recoverToTrack('manual');
      if (game.mode === 'paused') game.resume();
    }
  }
  // C = cycle camera (chase / wide / helm). It never shares a key with an action.
  if (code === 'KeyC' && game && game.mode !== 'title') game.cycleCamera();
  // T = restart the whole run (explicit, never shares a key with an action).
  if (code === 'KeyT' && game && game.mode !== 'title') game.restartRun();
  if (code === 'Escape' && !refViewer.classList.contains('hidden')) { closeRef(); return; }
  if ((code === 'KeyP' || code === 'Escape') && game) game.togglePause();
  if (code === 'KeyM') {
    audio.setMuted(!audio.muted);
    hud.setMuted(audio.muted);
  }
  pushInput();
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  pushInput();
});

function clearKeys() {
  keys.clear();
  pushInput();
}

window.addEventListener('blur', () => {
  clearKeys();
  if (game && (game.mode === 'running' || game.mode === 'countdown')) game.pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearKeys();
    if (game && (game.mode === 'running' || game.mode === 'countdown')) game.pause();
  }
});

document.getElementById('start-btn').addEventListener('click', () => {
  audio.unlock();
  if (game) game.begin();
});
document.getElementById('resume-btn').addEventListener('click', () => {
  if (game) game.resume();
});
document.getElementById('recover-btn').addEventListener('click', () => {
  if (game) {
    game.recoverToTrack('manual');
    if (game.mode === 'paused') game.resume();
  }
});
document.getElementById('restart-btn').addEventListener('click', () => {
  if (game) game.restartRun();
});
document.getElementById('again-btn').addEventListener('click', () => {
  if (game) game.restartRun();
});
document.querySelectorAll('[data-w]').forEach((btn) => {
  const current = weatherFromUrl();
  if (btn.dataset.w === current) btn.classList.add('active');
  btn.addEventListener('click', () => {
    const params = new URLSearchParams(location.search);
    params.set('w', btn.dataset.w);
    if ((params.get('q') || 'high') === 'high') params.delete('q');
    location.search = params.toString();
  });
});
document.querySelectorAll('[data-q]').forEach((btn) => {
  if (btn.dataset.q === QUALITY) btn.classList.add('active');
  btn.addEventListener('click', () => {
    const q = btn.dataset.q;
    const params = new URLSearchParams(location.search);
    if (q === 'high') params.delete('q'); else params.set('q', q);
    location.search = params.toString();
  });
});

// Draw each course from the same plan points as Track, without building five worlds.
function routeIcon(def) {
  const curve = new THREE.CatmullRomCurve3(def.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true);
  const path = curve.getSpacedPoints(96);
  const box = new THREE.Box3().setFromPoints(path);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const scale = 38 / Math.max(size.x, size.z);
  const pts = path.map(p => p.sub(center).multiplyScalar(scale));
  const d = pts.map(p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' ');
  return `<svg class="tc-route" viewBox="-24 -24 48 48" aria-hidden="true">
    <polygon points="${d}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${pts[0].x}" cy="${pts[0].z}" r="3.5" fill="currentColor" stroke="#143237" stroke-width="1.5"/>
  </svg>`;
}

const routeTips = {
  redstone: '缓坡 S 弯 · 跟线入门',
  granite: '双重窄峡 · 左右换线',
  ember: '开阔长直道 · 全速冲刺',
  serpent: '连续陡坡 · 借坡腾空',
  inkwell: '漫画蓝峡 · 节奏连弯',
};

// track picker: reloads with ?track=<id>, keeps weather / quality
const trackGrid = document.getElementById('track-grid');
if (trackGrid) {
  const current = trackDefFromUrl().id;
  TRACK_DEFS.forEach((def) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `track-card${def.id === current ? ' active' : ''}`;
    btn.dataset.track = def.id;
    btn.setAttribute('aria-pressed', String(def.id === current));
    btn.innerHTML = `
      ${routeIcon(def)}
      <span><span class="tc-name">${def.name}</span><span class="tc-tag">${routeTips[def.id]}</span></span>
      <span class="tc-meta"><span class="tc-diff">${def.difficulty}</span><span>${def.lapSeconds}s / LAP</span></span>
    `;
    btn.addEventListener('click', () => {
      if (def.id === current) return;
      const params = new URLSearchParams(location.search);
      params.set('track', def.id);
      location.search = params.toString();
    });
    trackGrid.appendChild(btn);
  });
}
document.getElementById('mute').addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  hud.setMuted(audio.muted);
});

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(DPR);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) {
    composer.setPixelRatio(DPR);
    composer.setSize(w, h);
  }
  if (gradePass) gradePass.uniforms.uRes.value.set(w, h);
  if (game && game.minimap) game.minimap.resize();
});

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  const now = performance.now() / 1000;

  if (game) {
    // Even substepping: every rendered frame advances the same amount of
    // simulated time, so the hull and the camera move in a straight line
    // instead of in 1/2/3-tick lurches.
    const n = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(dt / MAX_SUBSTEP - 1e-6)));
    const step = dt / n;
    for (let i = 0; i < n; i++) game.update(step, now);
    if (water) {
      const intensity = game.waterDrive();
      water.update(now, game.boat.pos, intensity, game.boat.forward());
    }
    if (gradePass) gradePass.uniforms.uTime.value = now;
    if (weather) weather.update(dt);
  }
  if (clouds) clouds.rotation.y = now * 0.0018;
  if (envProps) envProps.update(now);
  if (skyMesh && skyMesh.material.uniforms && skyMesh.material.uniforms.uTime) skyMesh.material.uniforms.uTime.value = now;
  if (window.__game && window.__game.plants) for (const pm of window.__game.plants) { if (pm.material.userData.uTime) pm.material.userData.uTime.value = now; }
  if (celPass) {
    // Concentrated speed lines and the halftone flicker both live in the pass.
    // Speed lines key off the hull's speed as a share of its top speed, and
    // only really draw once the boat is moving hard, so the title shot and a
    // boat idling on the line stay clean.
    celPass.uniforms.uTime.value = now;
    const b = game && game.boat;
    const speed = b ? THREE.MathUtils.clamp((b.normSpeed - 0.42) / 0.5, 0, 1) * (b.boosting ? 1.25 : 1) : 0;
    celPass.uniforms.uSpeed.value = THREE.MathUtils.clamp(speed, 0, 1.15);
  }
  renderer.info.reset();
  if (composer) composer.render();
  else renderer.render(scene, camera);
}

boot().catch((err) => {
  console.error('[sandstone] boot failed', err);
  const status = document.getElementById('load-status');
  if (status) status.textContent = `加载失败: ${err && err.message ? err.message : err}`;
  window.__boot = { ready: false, error: String(err) };
});

frame();
