import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Bold toy-paint palette. The source glb is a photoreal Blender boat: Chrome
// metalness 1 + clearcoat gelcoat + env-map IBL gave it a mirror finish that
// reflected the sky's sun disc and blew out the whole deck, worst on the hull.
// Flat cel colours with a warm rim read as a painted model instead.
const PAINT = {
  GelcoatOrange: '#f2682e',
  GelcoatOrangeDeep: '#d2451c',
  GlossWhite: '#fdf7e8',
  Navy: '#2a4f88',
  NavyDeep: '#1a3150',
  Chrome: '#cfdbe8',
  ChromeDark: '#8496a8',
  Teak0: '#c08a52',
  Teak1: '#cb9660',
  Teak2: '#d5a26b',
  Teak3: '#ab7745',
  LeatherCream: '#f6e6c8',
  LeatherCreamShade: '#e8cfa8',
  Carbon: '#333a44',
  GlassTint: '#a9dcf0',
  ScreenCyan: '#58ddff',
  ScreenWarm: '#ffc478',
  LedWarm: '#ffb468',
  LedBlue: '#74d2ff',
  NavRed: '#ff3b2f',
  NavGreen: '#45ff88',
  WetsuitNavy: '#1a2b45',
  VestYellow: '#ffcf3d',
  CrewSkin: '#f0b489',
  HairBrown: '#553019',
  HairBlonde: '#f0c977',
  Sunglasses: '#20242c',
};

function boatColor(name, src) {
  const hex = PAINT[name];
  const c = hex ? new THREE.Color(hex) : (src.color ? src.color.clone() : new THREE.Color('#ffffff'));
  // keep a lid on the albedo so a sun-facing panel cannot clip to white
  c.multiplyScalar(0.94);
  return c;
}

function upgradeMaterial(src) {
  const name = src.name || '';
  const color = boatColor(name, src);
  const named = (m) => {
    m.name = name;
    return m;
  };
  const toon = (opts = {}) => named(toonMaterial({ color, ramp: RAMP_PAINT, ...opts }));

  if (/chrome/i.test(name)) {
    // no mirrors on a toy: a pale metal that still catches a sun band
    return toon({ rim: { strength: 0.16 } });
  }
  if (/screen|navred|navgreen|navwhite|led/i.test(name)) {
    const m = toon({ emissive: color.clone(), emissiveIntensity: 1.1 });
    return m;
  }
  if (/glass/i.test(name)) {
    return toon({ transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  }
  if (/teak|leather|hair|carbon|sunglasses/i.test(name)) {
    return toon({ flatShading: true });
  }
  if (/wetsuit|vest|crewskin|navydeep/i.test(name)) {
    return toon({ flatShading: true });
  }
  // gelcoat, gloss white, navy: faceted low-poly hull with a warm cel rim
  return toon({ flatShading: true, rim: { strength: 0.10 } });
}


function loadGLB(url) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(url, resolve, undefined, reject);
  });
}

function angleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Boat {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.root = new THREE.Group();
    this.root.name = 'BoatRoot';
    this.pivot = new THREE.Group();
    this.pivot.name = 'BoatPivot';
    this.root.add(this.pivot);
    scene.add(this.root);

    this.pos = V();
    this.vel = V();
    this.heading = 0;
    this.steerSmooth = 0;
    this.throttleSmooth = 0;
    this.nitro = 1;
    this.boosting = false;
    this.time = 0;
    this.normSpeed = 0;
    this.bankRoll = 0;
    this.shake = 0;
    this.prevPos = V();
    this.trackHint = 0;
    this.events = [];
    this.input = { throttle: 0, brake: 0, steer: 0, boost: false };

    this.TOP = 24.5;
    this.TOP_BOOST = 33.5;
    this.ACCEL = 10.6;
    this.ACCEL_BOOST = 14.4;
    this.DRAG = 0.0175;
    this.DRAG_BOOST = 0.0128;
    this.GRIP = 7.0;
    this.GRIP_BOOST = 4.2;
    this.RADIUS = 1.1;

    // ramp state: the hull leaves the deck lip with vertical speed and flies
    // until it is back at the waterline
    this.airY = 0;
    this.airVy = 0;
    this.airborne = false;
    this.onRamp = false;
    this.rampPitch = 0;
  }

  async load() {
    const gltf = await loadGLB('./assets/boat.glb');
    const src = gltf.scene;
    src.rotation.y = -Math.PI / 2; // Blender +X bow -> three.js +Z forward
    src.updateMatrixWorld(true);

    const byMat = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      const mat = o.material;
      const key = mat.uuid;
      if (!byMat.has(key)) byMat.set(key, { mat, geos: [] });
      const g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      byMat.get(key).geos.push(g);
    });

    this.materials = [];
    byMat.forEach(({ mat, geos }) => {
      const merged = mergeGeometries(geos, false);
      if (!merged) return;
      const upgraded = upgradeMaterial(mat);
      upgraded.side = upgraded.transparent ? THREE.DoubleSide : THREE.FrontSide;
      if (upgraded.transparent) {
        upgraded.depthWrite = false;
        upgraded.opacity = THREE.MathUtils.clamp(upgraded.opacity ?? 1, 0.12, 0.42);
      }
      const mesh = new THREE.Mesh(merged, upgraded);
      mesh.frustumCulled = false;
      mesh.castShadow = !upgraded.transparent;
      mesh.receiveShadow = false;
      this.pivot.add(mesh);
      this.materials.push(upgraded);
    });

    // No inverted-hull ink shell: the authored hull is a thin 96-triangle shell
    // with open ends, so a back-face silhouette expands into a solid black
    // blob (and an offset of the full boat poked through the boot stripe as a
    // ragged black band). The cel bands plus the dark boot stripe carry the
    // cartoon read on their own.

    // blob contact shadow under the hull
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 7.4),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    shadow.name = 'BlobShadow';
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.06;
    shadow.renderOrder = 2;
    this.pivot.add(shadow);

    const box = new THREE.Box3().setFromObject(this.pivot);
    this.size = box.getSize(new THREE.Vector3());

    this.navMats = this.materials.filter((m) => /navred|navgreen|navwhite|led|screen/i.test(m.name || ''));
    this.spot = new THREE.SpotLight(0xffe0b0, 0, 60, 0.56, 0.82, 1.1);
    this.spot.position.set(0, 0.95, 2.35);
    this.spotTarget = new THREE.Object3D();
    this.spotTarget.position.set(0, 0.1, 22);
    this.pivot.add(this.spot);
    this.pivot.add(this.spotTarget);
    this.spot.target = this.spotTarget;
    this.deckLight = new THREE.PointLight(0xffc98a, 0, 9, 1.8);
    this.deckLight.position.set(0, 1.5, -0.6);
    this.pivot.add(this.deckLight);
    this.pivot.scale.setScalar(0.85);
    this.gripMul = 1;
    return this;
  }

  // Put the hull back on the racing line. Keeps race state (nitro, boost,
  // collision cooldowns) so the R recovery cannot be farmed for a free refill.
  recenter(t = this.track.startT, lateral = 0) {
    const f = this.track.frameAt(t);
    this.pos.copy(f.p).addScaledVector(f.right, lateral);
    this.pos.y = f.height;
    this.prevPos.copy(this.pos);
    this.heading = Math.atan2(f.tan.x, f.tan.z);
    this.vel.set(0, 0, 0);
    this.steerSmooth = 0;
    this.throttleSmooth = 0;
    this.normSpeed = 0;
    this.bankRoll = 0;
    this.shake = 0;
    this.pitchSmooth = 0;
    this.trackHint = Math.round(this.track.wrapT(t) * this.track.samples);
    this.events.length = 0;
    this.airY = 0;
    this.airVy = 0;
    this.airborne = false;
    this.onRamp = false;
    this.rampPitch = 0;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.heading, 0);
  }

  reset(t = this.track.startT, lateral = 0) {
    this.recenter(t, lateral);
    this.nitro = 1;
    this.boosting = false;
  }

  setNight(on) {
    for (const m of this.navMats || []) {
      if ('emissiveIntensity' in m) m.emissiveIntensity = on ? 2.0 : 0.7;
    }
    // The deck lamp used to run at 4.0 with bloom on top, which bleached the
    // cream cushions to pure white at night — the other half of the glare the
    // hull had. Keep it as a warm pool of light, not a floodlight.
    if (this.spot) this.spot.intensity = on ? 13 : 0;
    if (this.deckLight) this.deckLight.intensity = on ? 0.5 : 0;
  }

  forward() {
    return V(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  right() {
    const f = this.forward();
    return V(f.z, 0, -f.x);
  }

  stern() {
    const p = this.pos.clone().addScaledVector(this.forward(), -2.25);
    // the stern is 2.25 m behind: on a slope its waterline differs from the bow's
    const proj = this.track.project(p, this.trackHint, 12);
    p.y = proj.height;
    return p;
  }

  speedKmh() {
    return Math.hypot(this.vel.x, this.vel.z) * 3.6;
  }

  setInput(input, dt) {
    this.input.throttle = input.throttle ? 1 : 0;
    this.input.brake = input.brake ? 1 : 0;
    this.input.steer = input.steer || 0;
    this.input.boost = !!input.boost;
  }

  update(dt, time, colliders, active) {
    this.time = time;
    this.events.length = 0;
    this.prevPos.copy(this.pos);

    const targetThrottle = active ? this.input.throttle : 0;
    this.throttleSmooth += (targetThrottle - this.throttleSmooth) * Math.min(1, dt / 0.55);
    const wantBoost = active && this.input.boost && this.nitro > 0.02;
    this.boosting = wantBoost;

    if (wantBoost) this.nitro = Math.max(0, this.nitro - 0.34 * dt);
    else this.nitro = Math.min(1, this.nitro + 0.085 * dt);

    const maxSpeed = this.boosting ? this.TOP_BOOST : this.TOP;
    const fwd = this.forward();
    const right = this.right();

    let vF = this.vel.dot(fwd);
    let vL = this.vel.dot(right);

    if (active) {
      const boostMul = this.boosting ? this.ACCEL_BOOST : this.ACCEL;
      vF += boostMul * this.throttleSmooth * dt;
      if (this.input.brake) {
        if (vF > 0.2) vF -= 20 * dt;
        else vF -= 5.5 * dt;
      }
    }
    const drag = this.boosting ? this.DRAG_BOOST : this.DRAG;
    vF -= drag * vF * Math.abs(vF) * dt;
    vF -= 0.12 * vF * dt;
    if (!active) vF *= Math.exp(-1.6 * dt);
    vF = THREE.MathUtils.clamp(vF, -6.5, maxSpeed);

    const speedFactor = THREE.MathUtils.clamp(Math.abs(vF) / this.TOP, 0, 1.45);
    const steerTarget = active ? this.input.steer : 0;
    this.steerSmooth += (steerTarget - this.steerSmooth) * Math.min(1, dt / 0.18);
    const yawAuthority = (0.45 + 0.6 * Math.min(1, speedFactor)) * (this.boosting ? 1.22 : 1);
    // a jetboat can vector its thrust: keep a little low-speed authority so a
    // stopped boat pinned on a rock or bank can still be turned off it
    const engage = THREE.MathUtils.clamp(0.3 + Math.abs(vF) / 4.5, 0, 1);
    const dir = vF >= 0 ? 1 : -1;
    const turnRate = this.steerSmooth * yawAuthority * engage * dir * 1.18;
    this.heading += turnRate * dt;

    const tmp = fwd.clone().multiplyScalar(vF).addScaledVector(right, this.vel.dot(right));
    const nfwd = this.forward();
    const nright = this.right();
    const grip = (this.boosting ? this.GRIP_BOOST : this.GRIP) * (this.gripMul || 1);
    const nvF = tmp.dot(nfwd);
    const nvL = tmp.dot(nright) * Math.exp(-grip * dt);
    this.vel.copy(nfwd).multiplyScalar(nvF).addScaledVector(nright, nvL);
    this.pos.addScaledVector(this.vel, dt);

    // ---- channel bounds (horizontal) and surface height (vertical)
    // The hint window stays local so a hairpin cannot snap the projection onto
    // the other leg of the loop.
    const proj = this.track.project(this.pos, this.trackHint, 10);
    this.trackHint = proj.index;
    this.pos.y = proj.height;

    // ---- launch ramps: ride the deck, then fly off the lip
    if (!this.airborne) {
      const surface = this.track.rampSurface(this.pos);
      if (surface) {
        this.onRamp = true;
        // the lip is the last 12% of the deck; leaving it above 8 m/s launches
        const atLip = surface.k >= 0.94;
        this.pos.y = surface.y;
        this.rampPitch = -surface.slope;
        if (atLip && Math.abs(vF) > 8) {
          this.airborne = true;
          this.onRamp = false;
          // the hull is still at deck height: carry that height into the arc
          this.airY = Math.max(0, surface.y - proj.height);
          // vertical kick: the hull follows the deck slope, plus a small pop
          this.airVy = Math.min(7.2, Math.abs(vF) * Math.sin(surface.slope) * 0.85 + 0.6);
          this.events.push({ type: 'launch', x: this.pos.x, z: this.pos.z, speed: Math.abs(vF) });
        }
      } else {
        this.onRamp = false;
        this.rampPitch = THREE.MathUtils.lerp(this.rampPitch, 0, Math.min(1, dt * 8));
      }
    } else {
      this.airVy -= 21.0 * dt;
      this.airY += this.airVy * dt;
      this.pos.y = proj.height + this.airY;
      // nose-up on the way up, nose-down on the way down
      this.rampPitch = THREE.MathUtils.lerp(this.rampPitch, -this.airVy * 0.055, Math.min(1, dt * 3));
      if (this.airY <= 0 && this.airVy < 0) {
        this.airY = 0;
        this.airVy = 0;
        this.airborne = false;
        this.rampPitch = 0;
        this.events.push({
          type: 'land',
          x: this.pos.x, z: this.pos.z,
          power: Math.min(1.4, Math.abs(vF) / 22),
        });
      }
    }

    const maxLat = proj.halfWidth - 1.25;
    if (Math.abs(proj.lateral) > maxLat) {
      const sign = Math.sign(proj.lateral);
      // slide back inward by the excess only: never teleport to the projected
      // point, which would jump the boat along the track on a tight bend
      const excess = proj.lateral - sign * maxLat;
      this.pos.x -= proj.right.x * excess;
      this.pos.z -= proj.right.z * excess;
      const tanAngle = Math.atan2(proj.tangent.x, proj.tangent.z);
      const d = angleDelta(this.heading, tanAngle);
      this.heading += THREE.MathUtils.clamp(d, -0.9 * dt * 6, 0.9 * dt * 6);
      this.vel.multiplyScalar(Math.exp(-1.4 * dt));
      this.shake = Math.max(this.shake, 0.12);
      this.events.push({ type: 'bank', x: this.pos.x, z: this.pos.z, side: sign });
    }

    // ---- swept rock collision
    for (const c of colliders) {
      const fresh = c.cooldown <= 0;
      c.cooldown = Math.max(0, c.cooldown - dt);
      const cx = c.x, cz = c.z;
      const ax = this.prevPos.x, az = this.prevPos.z;
      const bx = this.pos.x, bz = this.pos.z;
      const abx = bx - ax, abz = bz - az;
      const len2 = abx * abx + abz * abz;
      let u = len2 > 1e-6 ? ((cx - ax) * abx + (cz - az) * abz) / len2 : 0;
      u = THREE.MathUtils.clamp(u, 0, 1);
      const qx = ax + abx * u, qz = az + abz * u;
      const d = Math.hypot(cx - qx, cz - qz);
      const rSum = c.r + this.RADIUS;
      if (d >= rSum) continue;

      // contact normal: from the rock toward the hull
      const nx = (qx - cx) / (d || 1);
      const nz = (qz - cz) / (d || 1);
      const pen = rSum - d + 0.05;
      const dotR = nx * proj.right.x + nz * proj.right.z;
      const pushLat = proj.lateral + dotR * pen;

      let ex = nx, ez = nz;
      if (Math.abs(pushLat) <= maxLat - 0.01) {
        // open water: a plain push-out is enough
        this.pos.x = qx + nx * pen;
        this.pos.z = qz + nz * pen;
      } else {
        // pinned between the rock and the bank: slide around the obstacle on
        // the channel side instead of bouncing out of bounds every frame
        const theta = Math.acos(THREE.MathUtils.clamp(d / rSum, -1, 1));
        const ct = Math.cos(theta), st = Math.sin(theta);
        const reach = rSum + 0.08;
        const latOf = (px, pz) => proj.lateral + (px - this.pos.x) * proj.right.x + (pz - this.pos.z) * proj.right.z;
        const opts = [
          { x: cx + (nx * ct - nz * st) * reach, z: cz + (nx * st + nz * ct) * reach },
          { x: cx + (nx * ct + nz * st) * reach, z: cz + (-nx * st + nz * ct) * reach },
        ].filter((p) => Math.abs(latOf(p.x, p.z)) <= maxLat);

        if (opts.length) {
          // prefer the way the hull is already travelling, else the side with
          // more room; either way it is a slide along the rock surface
          const vdot = (p) => this.vel.x * (p.x - this.pos.x) + this.vel.z * (p.z - this.pos.z);
          opts.sort((a, b) => vdot(b) - vdot(a));
          this.pos.x = opts[0].x;
          this.pos.z = opts[0].z;
          ex = (opts[0].x - cx) / reach;
          ez = (opts[0].z - cz) / reach;
        } else {
          // no room to slide: push out and clamp back inside the channel
          this.pos.x = qx + nx * pen;
          this.pos.z = qz + nz * pen;
          const lat2 = proj.lateral + dotR * pen;
          const over = lat2 - Math.sign(lat2) * maxLat;
          this.pos.x -= proj.right.x * over;
          this.pos.z -= proj.right.z * over;
          ex = proj.tangent.x;
          ez = proj.tangent.z;
        }
      }

      // steer the hull along the escape so throttle drives it free
      const escapeAngle = Math.atan2(ex, ez);
      const dAng = angleDelta(this.heading, escapeAngle);
      this.heading += THREE.MathUtils.clamp(dAng, -0.55, 0.55);

      // keep the tangential momentum, absorb the component into the rock
      const vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) {
        this.vel.x -= 1.25 * vn * nx;
        this.vel.z -= 1.25 * vn * nz;
      }
      this.vel.multiplyScalar(0.78);

      // only a real impact scores; grinding along a rock edge does not
      if (fresh && vn < -2.5) {
        this.shake = 0.55;
        c.cooldown = 1.0;
        this.events.push({ type: 'rock', x: cx, y: c.y || 0, z: cz, r: c.r });
      }
    }

    this.normSpeed = THREE.MathUtils.clamp(Math.abs(vF) / this.TOP, 0, 1.4);
    const bob = Math.sin(time * 2.1) * 0.025 + Math.sin(time * 3.7) * 0.012;
    const lift = this.normSpeed * 0.06 + (this.boosting ? 0.03 : 0);
    this.pitchSmooth = THREE.MathUtils.lerp(
      this.pitchSmooth || 0,
      Math.atan(proj.tangent ? this.track.slopeAt(proj.t) : 0) * dir,
      Math.min(1, dt * 2.6)
    );
    this.root.position.set(this.pos.x, this.pos.y + bob + lift, this.pos.z);
    this.root.rotation.set(0, this.heading, 0);
    this.bankRoll = THREE.MathUtils.lerp(
      this.bankRoll,
      -this.steerSmooth * (0.05 + 0.07 * Math.min(1, this.normSpeed)) - turnRate * 0.035,
      Math.min(1, dt * 6)
    );
    this.pivot.rotation.z = this.bankRoll;
    const deckPitch = this.onRamp || this.airborne ? this.rampPitch : 0;
    this.pivot.rotation.x = -0.02 - Math.min(1, this.normSpeed) * 0.075 - (this.boosting ? 0.035 : 0) - this.pitchSmooth * 0.9 + deckPitch;
    this.shake = Math.max(0, this.shake - dt * 1.8);

    return {
      proj,
      speed: Math.hypot(this.vel.x, this.vel.z),
      normSpeed: this.normSpeed,
      boosting: this.boosting,
      events: this.events,
      height: this.pos.y,
      slope: this.pitchSmooth,
      airborne: this.airborne,
      onRamp: this.onRamp,
      airY: this.airY,
    };
  }
}
