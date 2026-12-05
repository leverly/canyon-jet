import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function upgradeMaterial(src) {
  const name = src.name || '';
  const color = src.color ? src.color.clone() : new THREE.Color('#ffffff');
  const phys = (opts) => {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      map: src.map || null,
      roughness: src.roughness ?? 0.5,
      metalness: src.metalness ?? 0,
      envMapIntensity: 1.0,
      ...opts,
    });
    m.name = name;
    return m;
  };
  if (/chrome/i.test(name)) {
    return phys({ metalness: 1, roughness: /dark/i.test(name) ? 0.24 : 0.15, envMapIntensity: 1.0 });
  }
  if (/teak/i.test(name)) {
    return phys({ roughness: 0.62, metalness: 0, envMapIntensity: 0.18 });
  }
  if (/leather/i.test(name)) {
    return phys({
      roughness: 0.6, metalness: 0, envMapIntensity: 0.45,
      sheen: 0.55, sheenRoughness: 0.65, sheenColor: new THREE.Color('#fff1d6'),
    });
  }
  if (/gelcoat/i.test(name)) {
    const m = phys({
      roughness: 0.34, metalness: 0.02, envMapIntensity: 0.85,
      clearcoat: 0.45, clearcoatRoughness: 0.12,
    });
    if (/gelcoatorange/i.test(name)) m.color.set('#cf4a14');
    return m;
  }
  if (/glosswhite/i.test(name)) {
    return phys({ roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.12, envMapIntensity: 0.75 });
  }
  if (/carbon/i.test(name)) {
    return phys({ roughness: 0.36, metalness: 0.45, envMapIntensity: 0.8 });
  }
  if (/glass/i.test(name)) {
    return phys({
      roughness: 0.08, metalness: 0, envMapIntensity: 1.1,
      transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide,
    });
  }
  if (/screen|navred|navgreen|navwhite|led/i.test(name)) {
    const m = src.clone();
    if (m.emissive) m.emissiveIntensity = Math.max(m.emissiveIntensity || 1, 2.4);
    m.toneMapped = true;
    return m;
  }
  return src;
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
        upgraded.opacity = Math.min(upgraded.opacity ?? 1, 0.32);
      }
      const mesh = new THREE.Mesh(merged, upgraded);
      mesh.frustumCulled = false;
      mesh.castShadow = !upgraded.transparent;
      mesh.receiveShadow = false;
      this.pivot.add(mesh);
      this.materials.push(upgraded);
    });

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

  reset(t = this.track.startT, lateral = 0) {
    const f = this.track.frameAt(t);
    this.pos.copy(f.p).addScaledVector(f.right, lateral);
    this.prevPos.copy(this.pos);
    this.heading = Math.atan2(f.tan.x, f.tan.z);
    this.vel.set(0, 0, 0);
    this.steerSmooth = 0;
    this.throttleSmooth = 0;
    this.nitro = 1;
    this.boosting = false;
    this.normSpeed = 0;
    this.bankRoll = 0;
    this.shake = 0;
    this.pitchSmooth = 0;
    this.trackHint = Math.round(this.track.wrapT(t) * this.track.samples);
    this.events.length = 0;
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.heading, 0);
  }

  setNight(on) {
    for (const m of this.navMats || []) {
      if ('emissiveIntensity' in m) m.emissiveIntensity = on ? 3.6 : 1.2;
    }
    if (this.spot) this.spot.intensity = on ? 30 : 0;
    if (this.deckLight) this.deckLight.intensity = on ? 4.0 : 0;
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
    const proj = this.track.project(p, this.trackHint, 40);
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
    const engage = THREE.MathUtils.clamp(Math.abs(vF) / 4.5, 0, 1);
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
    const proj = this.track.project(this.pos, this.trackHint);
    this.trackHint = proj.index;
    this.pos.y = proj.height;
    const maxLat = proj.halfWidth - 1.25;
    if (Math.abs(proj.lateral) > maxLat) {
      const sign = Math.sign(proj.lateral);
      this.pos.copy(proj.point).addScaledVector(proj.right, sign * maxLat);
      const tanAngle = Math.atan2(proj.tangent.x, proj.tangent.z);
      const d = angleDelta(this.heading, tanAngle);
      this.heading += THREE.MathUtils.clamp(d, -0.9 * dt * 6, 0.9 * dt * 6);
      this.vel.multiplyScalar(Math.exp(-1.4 * dt));
      this.shake = Math.max(this.shake, 0.12);
      this.events.push({ type: 'bank', x: this.pos.x, z: this.pos.z, side: sign });
    }

    // ---- swept rock collision
    const step = V().subVectors(this.pos, this.prevPos);
    for (const c of colliders) {
      c.cooldown = Math.max(0, c.cooldown - dt);
      if (c.cooldown > 0) continue;
      const cx = c.x, cz = c.z;
      const ax = this.prevPos.x, az = this.prevPos.z;
      const bx = this.pos.x, bz = this.pos.z;
      const abx = bx - ax, abz = bz - az;
      const len2 = abx * abx + abz * abz;
      let u = len2 > 1e-6 ? ((cx - ax) * abx + (cz - az) * abz) / len2 : 0;
      u = THREE.MathUtils.clamp(u, 0, 1);
      const qx = ax + abx * u, qz = az + abz * u;
      const d = Math.hypot(cx - qx, cz - qz);
      if (d < c.r + this.RADIUS) {
        const nx = (qx - cx) / (d || 1);
        const nz = (qz - cz) / (d || 1);
        this.pos.x = cx + nx * (c.r + this.RADIUS + 0.05);
        this.pos.z = cz + nz * (c.r + this.RADIUS + 0.05);
        const baseAngle = Math.atan2(nx, nz);
        const dAng = angleDelta(this.heading, baseAngle);
        this.heading += THREE.MathUtils.clamp(dAng, -0.5, 0.5);
        this.vel.multiplyScalar(0.24);
        this.shake = 0.55;
        c.cooldown = 0.7;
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
    this.pivot.rotation.x = -0.02 - Math.min(1, this.normSpeed) * 0.075 - (this.boosting ? 0.035 : 0) - this.pitchSmooth * 0.9;
    this.shake = Math.max(0, this.shake - dt * 1.8);

    return {
      proj,
      speed: Math.hypot(this.vel.x, this.vel.z),
      normSpeed: this.normSpeed,
      boosting: this.boosting,
      events: this.events,
      height: this.pos.y,
      slope: this.pitchSmooth,
    };
  }
}
