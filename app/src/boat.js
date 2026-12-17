import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';
import { installRaceKit } from './raceModel.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Bold toy-paint palette. The source glb is a photoreal Blender boat: Chrome
// metalness 1 + clearcoat gelcoat + env-map IBL gave it a mirror finish that
// reflected the sky's sun disc and blew out the whole deck, worst on the hull.
// Flat cel colours with a warm rim read as a painted model instead.
const PAINT = {
  GelcoatOrange: '#ca5425',
  Navy: '#213e64',
  NavyDeep: '#16283e',
  Chrome: '#8899a3',
  ChromeDark: '#526477',
  Teak0: '#c08a52',
  Teak1: '#cb9660',
  Teak2: '#d5a26b',
  Teak3: '#ab7745',
  LeatherCream: '#c9b993',
  LeatherCreamShade: '#b29a78',
  Carbon: '#333a44',
  GlassTint: '#709aaf',
  ScreenCyan: '#339cba',
  ScreenWarm: '#ffc478',
  LedWarm: '#ffb468',
  LedBlue: '#74d2ff',
  NavRed: '#ff3b2f',
  NavGreen: '#45ff88',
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
  // The boat shares the canyon's light rig, which is tuned so rock reads mid-
  // frame. On the hull's bright gelcoat every toon band lands above 1.0, ACES
  // crushes the four steps into one flat saturated orange, and the hull reads
  // as an emissive slab. Scaling only the diffuse response here keeps the
  // canyon's brightness and gives the hull real cel bands again. Emissive
  // screens/LEDs are untouched, so they still read as switched-on lights.
  const BOAT_GAIN = 0.52;
  const toon = (opts = {}) => named(toonMaterial({ color, ramp: RAMP_PAINT, gain: BOAT_GAIN, ...opts }));

  if (/chrome/i.test(name)) {
    // Satin metal: thin wheel and windscreen edges should not flare white.
    return toon();
  }
  if (/screen|navred|navgreen|navwhite|led/i.test(name)) {
    const m = toon({ emissive: color.clone(), emissiveIntensity: 1.1 });
    return m;
  }
  if (/glass/i.test(name)) {
    return toon({ transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  }
  if (/teak|leather|carbon|navydeep/i.test(name)) {
    return toon({ flatShading: true });
  }
  return toon({ flatShading: true, rim: { strength: 0.035 } });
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
    this.boostLift = 0;
    this.recharging = false;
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

    // ramp state: the hull is a projectile in the vertical axis. It rides the
    // river (which climbs into crests and drops into pools) and any timber deck
    // on top of it, and leaves the surface whenever the surface falls away
    // faster than it can follow.
    this.airY = 0;
    this.vy = 0;
    this.airborne = false;
    this.onRamp = false;
    this.rampPitch = 0;
    this.surfWasDeck = false;
    this.surfWasMega = false;
    this.surfDeckK = 0;
    this.lastJumpMega = false;
    this.airTime = 0;
    this.climbVy = 0;

    // power-up states (turbo pad / ring boost / energy shield)
    this.turboTimer = 0;
    this.shieldTimer = 0;
  }

  async load() {
    const gltf = await loadGLB('./assets/boat.glb');
    const src = gltf.scene;
    src.rotation.y = -Math.PI / 2; // Blender +X bow -> three.js +Z forward
    src.updateMatrixWorld(true);

    const byMat = new Map();
    src.traverse((o) => {
      if (!o.isMesh) return;
      // Remove all 33 rider nodes before batching (the watch and straps share
      // cockpit materials). Race trim replaces the leisure stern and old rails.
      if (/^(Rider_|Sunpad|SwimTeak|Ladder_|Jet_|Stern_|Boat_(Strake|BootNavy|SheerWhite|RubRail))/.test(o.name)) return;
      // The new belt and low buckets replace these parts, including the
      // original floating piping and stitches above the seat backs.
      if (/^(BowRail|GrabRail|GrabPost|Cleat|CupHolder|CupHole|BowPad|Seat_\w+_(Back|PipeBack|Stitch))/.test(o.name)) return;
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

    this.raceKit = installRaceKit(this.pivot);
    this.raceKit.setFirstPerson(this.firstPerson);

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

    // Translucent 3D energy shield bubble (visible while shieldTimer > 0)
    const shieldGeo = new THREE.IcosahedronGeometry(2.65, 1);
    const shieldMat = new THREE.MeshBasicMaterial({
      color: 0x62f5ff,
      transparent: true,
      opacity: 0.24,
      wireframe: true,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.set(0, 0.85, 0);
    this.shieldMesh.visible = false;
    this.pivot.add(this.shieldMesh);

    this.pivot.scale.setScalar(0.85);
    this.gripMul = 1;
    return this;
  }

  setFirstPerson(on) {
    this.firstPerson = !!on;
    this.raceKit?.setFirstPerson(this.firstPerson);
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
    this.vy = 0;
    this.airborne = false;
    this.onRamp = false;
    this.rampPitch = 0;
    this.surfWasDeck = false;
    this.surfWasMega = false;
    this.surfDeckK = 0;
    this.lastJumpMega = false;
    this.airTime = 0;
    this.climbVy = 0;
    this.groundT = 0;
    this.raceKit?.reset();
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.heading, 0);
  }

  reset(t = this.track.startT, lateral = 0) {
    this.recenter(t, lateral);
    this.nitro = 1;
    this.boosting = false;
    this.boostLift = 0;
    this.recharging = false;
    this.turboTimer = 0;
    this.shieldTimer = 0;
    if (this.shieldMesh) this.shieldMesh.visible = false;
  }

  triggerTurbo(duration = 1.75, kick = 8.5) {
    this.turboTimer = Math.max(this.turboTimer, duration);
    const fwd = this.forward();
    const cur = this.vel.dot(fwd);
    const target = Math.min(this.TOP_BOOST * 1.24, Math.max(cur + kick, this.TOP * 1.25));
    this.vel.addScaledVector(fwd, Math.max(0, target - cur));
  }

  activateShield(duration = 6.5) {
    this.shieldTimer = Math.max(this.shieldTimer, duration);
  }

  refillNitro(amount = 0.42) {
    this.nitro = Math.min(1, this.nitro + amount);
  }

  consumeShield() {
    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      if (this.shieldMesh) this.shieldMesh.visible = false;
      return true;
    }
    return false;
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
    this.turboTimer = Math.max(0, this.turboTimer - dt);
    this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.shieldMesh) {
      this.shieldMesh.visible = this.shieldTimer > 0;
      if (this.shieldMesh.visible) {
        this.shieldMesh.rotation.y = time * 1.6;
        this.shieldMesh.rotation.x = time * 0.9;
        const pulse = 1 + Math.sin(time * 8) * 0.04;
        this.shieldMesh.scale.setScalar(pulse);
      }
    }

    // Holding boost at empty used to pulse on every fifth physics step.
    // Accumulate a usable charge before re-engaging; pads work independently.
    if (this.nitro <= 0.02) this.recharging = true;
    else if (this.nitro >= 0.20 || !this.input.boost) this.recharging = false;
    const wantBoost = active && this.input.boost && !this.recharging;
    this.boosting = wantBoost || this.turboTimer > 0;
    this.boostLift = THREE.MathUtils.damp(this.boostLift, this.boosting ? 1 : 0, 10, dt);

    if (wantBoost) this.nitro = Math.max(0, this.nitro - 0.34 * dt);
    else this.nitro = Math.min(1, this.nitro + 0.085 * dt);

    const turboBonus = this.turboTimer > 0 ? 7.5 : 0;
    const shieldBonus = this.shieldTimer > 0 ? 2.5 : 0;
    const baseMax = (this.boosting ? this.TOP_BOOST : this.TOP) + turboBonus + shieldBonus;
    const fwd = this.forward();
    const right = this.right();

    let vF = this.vel.dot(fwd);
    let vL = this.vel.dot(right);

    if (active) {
      const boostMul = this.boosting ? this.ACCEL_BOOST : this.ACCEL;
      vF += boostMul * this.throttleSmooth * dt;
      if (this.turboTimer > 0) vF += 8.5 * dt;
      if (this.input.brake) {
        if (vF > 0.2) vF -= 20 * dt;
        else vF -= 5.5 * dt;
      }
    }
    const drag = this.boosting ? this.DRAG_BOOST : this.DRAG;
    vF -= drag * vF * Math.abs(vF) * dt;
    vF -= 0.12 * vF * dt;
    if (!active) vF *= Math.exp(-1.6 * dt);

    // Gravity along the grade: a descent pulls the hull faster downhill and a
    // climb bleeds speed. Without this the elevation profile was only a camera
    // tilt — the boat crossed a 15 m climb at exactly the same speed as it
    // crossed the flat, so nothing about the river felt like a river. The
    // look-ahead sample gives a little anticipation into the drop. Scaled by
    // speed so a hull sitting still on a slope does not creep: in the water the
    // hull is held by the river, not rolling downhill like a cart.
    const n = this.track.samples;
    const grade = this.track.slopes[(this.trackHint + 6) % n] || 0;
    const drift = THREE.MathUtils.clamp(Math.abs(vF) / 6, 0, 1);
    if (active) vF -= 9.0 * grade * drift * dt;
    // and a drop can carry the hull past its flat-water top speed
    const maxSpeed = baseMax + Math.max(0, -grade) * 16 * drift;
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
    const waterY = proj.height;

    // ---- one vertical rule for the whole river
    // The hull rides the surface (river + any timber deck on top) and only
    // leaves it when the surface genuinely falls away — a ramp lip, or a crest
    // where the ballistic arc from the hull's climb rate clears the water
    // ahead. Two guards keep that from degenerating into a hop every frame:
    //   * a launch must clear the water by a visible margin, so the
    //     sub-decimetre ripple of the spline on a gentle roll stays glued, and
    //   * after landing the hull is sticky for a moment, so it cannot chain-
    //     fire off the same crest it just cleared.
    const G = 21.0;
    const deck = this.airborne ? null : this.track.rampSurface(this.pos);
    const surfaceY = deck ? Math.max(waterY, deck.y) : waterY;
    this.groundT = Math.max(0, (this.groundT || 0) - dt);

    if (this.airborne) {
      this.airTime += dt;
      this.vy -= G * dt;
      const y = this.pos.y + this.vy * dt;
      if (y <= surfaceY) {
        this.pos.y = surfaceY;
        const impact = Math.abs(this.vy);
        const airDuration = this.airTime;
        const wasMega = this.lastJumpMega;
        this.vy = 0;
        this.airTime = 0;
        this.lastJumpMega = false;
        this.airborne = false;
        this.rampPitch = 0;
        this.groundT = 0.14;
        this.raceKit?.land(impact / 12);
        this.events.push({
          type: 'land',
          x: this.pos.x, z: this.pos.z,
          power: Math.min(1.5, impact / 12),
          airTime: airDuration,
          mega: wasMega,
        });
      } else {
        this.pos.y = y;
        // nose-up on the way up, nose-down on the way down
        this.rampPitch = THREE.MathUtils.lerp(this.rampPitch, -this.vy * 0.055, Math.min(1, dt * 3));
      }
    } else {
      const vSurf = deck
        ? Math.abs(vF) * deck.grade
        : vF * this.track.slopeAt(proj.t);
      this.climbVy = Math.max(vSurf, (this.climbVy || 0) * Math.exp(-dt * 6));

      const lipLaunch = deck == null && this.surfWasDeck && this.climbVy > 1.2 && Math.abs(vF) > 7;
      let crestLaunch = false;
      if (deck == null && this.climbVy > 2.6 && Math.abs(vF) > 8) {
        const speedAhead = Math.max(8, Math.abs(vF));
        for (const aheadM of [3, 5, 8]) {
          const tA = aheadM / speedAhead;
          const yArc = this.pos.y + this.climbVy * tA - 0.5 * G * tA * tA;
          const ySurf = this.pos.y + this.track.slopeAhead(proj.t, aheadM);
          if (yArc - ySurf > 0.5) { crestLaunch = true; break; }
        }
      }

      if (this.groundT <= 0 && (lipLaunch || crestLaunch)) {
        this.airborne = true;
        this.airTime = 0;
        this.onRamp = false;
        const isMega = lipLaunch && this.surfWasMega && this.surfDeckK > 0.85;
        this.lastJumpMega = isMega;
        const kick = isMega ? 1.38 : 1.0;
        this.vy = (lipLaunch ? Math.max(this.climbVy, 2.4) : this.climbVy) * kick;
        if (isMega) {
          this.vy = Math.max(this.vy, 11.2);
          this.triggerTurbo(1.15, 5.5);
        }
        this.pos.y += this.vy * dt;
        if ((this.vy * this.vy) / (2 * G) > 0.6) {
          this.events.push({ type: 'launch', x: this.pos.x, z: this.pos.z, speed: Math.abs(vF), mega: isMega });
        }
      } else {
        this.pos.y = surfaceY;
        this.vy = THREE.MathUtils.clamp(vSurf, -14, 12);
        this.onRamp = !!deck;
        this.rampPitch = deck
          ? -deck.slope
          : THREE.MathUtils.lerp(this.rampPitch, 0, Math.min(1, dt * 8));
      }
      this.surfWasDeck = !!deck;
      this.surfWasMega = !!(deck && deck.mega);
      this.surfDeckK = deck ? deck.k : 0;
    }
    this.airY = Math.max(0, this.pos.y - waterY);

    const maxLat = proj.halfWidth - 1.25;
    // While airborne, hold the hull a little further inside the channel: a
    // landing on the clamp line immediately reads as a bank scrape, and in the
    // air there is no water to scrape — a wider margin lands the jump clean.
    const limit = this.airborne ? maxLat - 0.4 : maxLat;
    if (Math.abs(proj.lateral) > limit) {
      const sign = Math.sign(proj.lateral);
      // slide back inward by the excess only: never teleport to the projected
      // point, which would jump the boat along the track on a tight bend
      const excess = proj.lateral - sign * limit;
      this.pos.x -= proj.right.x * excess;
      this.pos.z -= proj.right.z * excess;
      if (this.airborne) {
        // A hull in the air that drifts over the bank is not scraping water:
        // it is about to fly into the canyon wall, so keep it inside the channel
        // but without the scrape audio, spray or speed penalty.
      } else {
        const tanAngle = Math.atan2(proj.tangent.x, proj.tangent.z);
        const d = angleDelta(this.heading, tanAngle);
        this.heading += THREE.MathUtils.clamp(d, -0.9 * dt * 6, 0.9 * dt * 6);
        this.vel.multiplyScalar(Math.exp(-1.4 * dt));
        this.shake = Math.max(this.shake, 0.12);
        this.events.push({ type: 'bank', x: this.pos.x, z: this.pos.z, side: sign });
      }
    }

    // ---- swept rock collision (flying high clears boulders cleanly!)
    for (const c of colliders) {
      const fresh = c.cooldown <= 0;
      c.cooldown = Math.max(0, c.cooldown - dt);
      if (this.airY > 1.55) continue;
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
        c.cooldown = 1.0;
        if (this.consumeShield()) {
          this.shake = 0.25;
          this.events.push({ type: 'shieldBlock', x: cx, y: c.y || 0, z: cz });
        } else {
          this.shake = 0.55;
          this.events.push({ type: 'rock', x: cx, y: c.y || 0, z: cz, r: c.r });
        }
      }
    }

    this.normSpeed = THREE.MathUtils.clamp(Math.abs(vF) / this.TOP, 0, 1.4);
    const bob = Math.sin(time * 2.1) * 0.025 + Math.sin(time * 3.7) * 0.012;
    const lift = this.normSpeed * 0.06 + this.boostLift * 0.03;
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
    this.pivot.rotation.x = -0.02 - Math.min(1, this.normSpeed) * 0.075 - this.boostLift * 0.035 - this.pitchSmooth * 0.9 + deckPitch;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.raceKit?.update(dt, this);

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
