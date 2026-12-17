import * as THREE from 'three';
import { Spray } from './effects.js';
import { RACE_LAPS } from './track.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';
import { RacingMesh } from './raceModel.js';

export const FIELD_SIZE = 6; // player + five rivals

export const PLAYER_TEAM = { id: 'you', name: 'YOU', color: '#f3e3b4', accent: '#e8703a' };

export const RIVAL_TEAMS = [
  { id: 'viper', name: 'VIPER', color: '#2ec4b6', accent: '#0b4f49' },
  { id: 'kestrel', name: 'KESTREL', color: '#f0b429', accent: '#6a4a06' },
  { id: 'mantis', name: 'MANTIS', color: '#d1495b', accent: '#5c1622' },
  { id: 'cobra', name: 'COBRA', color: '#7b61ff', accent: '#2c1d6b' },
  { id: 'wren', name: 'WREN', color: '#8bbf3a', accent: '#35521a' },
];

// Starting grid: six slots, two abreast, three rows. A larger t is further
// along the lap, so slot 0 sits on the front row and slot 5 (the player) at
// the back of the pack.
export function gridSlots(track) {
  const rowGap = 9.2 / track.totalArc; // metres -> fraction of a lap
  const slots = [];
  for (let i = 0; i < FIELD_SIZE; i++) {
    const row = Math.floor(i / 2);
    slots.push({
      t: track.wrapT(track.startT + (2 - row) * rowGap),
      lateral: (i % 2 ? 1 : -1) * 3.05,
      row,
    });
  }
  return slots;
}

const angleDelta = (a, b) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const clamp = THREE.MathUtils.clamp;

// ---------------------------------------------------------------- geometry
// The whole rival, including both riders and the twin jets, stays one draw.
function buildRivalGeometry(team) {
  const b = new RacingMesh();
  const paint = team.color, accent = team.accent;
  const cream = '#fff8e6', dark = '#132138', glass = '#326482';
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  // z, beam radius, sheer and keel heights. A continuous deck closes the
  // cockpit so even a low side view never sees through to the water.
  const sections = [[-2.76, .78, .63, -.10], [-2.35, .91, .68, -.18],
    [-1.4, .99, .70, -.22], [-.42, 1.02, .72, -.25], [.65, 1, .73, -.16],
    [1.42, .87, .75, -.04], [2, .65, .77, .10], [2.58, .33, .77, .28], [2.92, .025, .75, .42]];
  for (const side of [-1, 1]) {
    let prev;
    for (const [z, w, y, keel] of sections) {
      const p = (u, h) => point(side * w * u, h, z);
      const row = [p(0, keel), p(.8, .26), p(.92, y - .21), p(.99, y - .105),
        p(1, y - .05), p(.93, y + .05), p(.79, y + .05), p(.73, y), p(.16, y + .02), p(0, y + .02)];
      const colors = [accent, paint, cream, dark, paint, cream, accent, z <= .65 ? dark : paint, z <= .65 ? dark : cream];
      if (prev) colors.forEach((c, i) => b.quad(prev[i], prev[i + 1], row[i + 1], row[i], c));
      if (!prev || z === 2.92) for (let i = 1; i < row.length - 1; i++) b.tri(row[0], row[i], row[i + 1], dark);
      prev = row;
    }
    const x = side * .315;
    b.box(x, .92, -.75, .46, .37, .12, dark, -.15);
    b.box(x, .98, -.817, .28, .083, .024, paint);
    b.oval(x, 1.015, -.48, .235, .29, .175, '#ffad22', 8, 5);
    b.oval(x, 1.46, -.416, .265, .27, .27, side > 0 ? paint : cream, 10, 6);
    b.oval(x, 1.437, -.4, .28, .106, .3, dark, 10, 4);
    b.box(x, 1.434, -.694, .122, .07, .029, side > 0 ? cream : paint);
    b.oval(x, 1.436, -.168, .222, .089, .08, glass, 8, 4);
    if (side > 0) {
      b.tri(point(x, 1.67, -.36), point(x, 1.84, -.63), point(x, 1.59, -.65), cream);
    } else {
      for (const s of [-1, 1]) b.tube(point(x + s * .135, 1.632, -.43),
        point(x + s * .215, 1.818, -.50), .096, paint, .012, 5);
    }
    b.jet(side * .36, .32, -2.74, .196, cream);
    b.box(side * .406, .561, -2.77, .41, .068, .037, '#ff4231');
    b.box(side * .47, .856, -2.114, .316, .035, .46, accent);
    for (let i = 0; i < 3; i++) b.box(side * .47, .888, -2.28 + i * .155, .326, .03, .06, dark);
  }
  b.box(0, .716, -2.07, 1.49, .25, 1.22, paint);
  b.box(0, .845, -2.07, .334, .019, 1.22, cream);
  b.box(0, .861, -2.07, .065, .019, 1.22, paint);
  b.box(0, .824, .23, 1.14, .19, .32, dark);
  b.quad(point(-.64, .82, .52), point(.64, .82, .52), point(.6, 1.18, .34), point(-.6, 1.18, .34), glass);
  b.box(0, 1.18, .34, 1.24, .043, .043, cream);
  return b.geometry();
}

function markerTexture(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  // a slim down-chevron: reads as "rival ahead", never as scenery
  ctx.strokeStyle = color;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 20);
  ctx.lineTo(32, 40);
  ctx.lineTo(50, 20);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(16, 21);
  ctx.lineTo(32, 38);
  ctx.lineTo(48, 21);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- rivals
export class Rivals {
  constructor({ scene, track, colliders, pads = [] }) {
    this.pads = pads;
    this.scene = scene;
    this.track = track;
    this.colliders = colliders;
    this.group = new THREE.Group();
    this.group.name = 'Rivals';
    scene.add(this.group);

    this.spray = new Spray(scene, 240);
    this.rngSeed = 0x5eed1;
    this.time = 0;
    this.contact = 0;
    this.playerContactT = 0;
    this.speedProfile = this.buildSpeedProfile();
    // static obstacle lines, resolved once instead of every physics step
    this.rockLines = colliders.map((c) => {
      const cp = track.projectGlobal(c);
      return {
        x: c.x,
        z: c.z,
        r: c.r,
        halfWidth: cp.halfWidth,
        line: clamp(cp.lateral / Math.max(1, cp.halfWidth), -1, 1),
      };
    });
    // same cel shading as the player's boat so the field reads as one style
    this.material = toonMaterial({
      vertexColors: true,
      gain: .54,
      ramp: RAMP_PAINT,
      side: THREE.DoubleSide,
    });
    this.shadowTex = this.blobShadowTexture();
    this.racers = RIVAL_TEAMS.map((team, i) => this.makeRacer(team, i));
    this.player = {
      ...PLAYER_TEAM,
      isPlayer: true,
      progress: 0,
      lap: 1,
      finished: false,
      finishTime: Infinity,
      pos: new THREE.Vector3(),
      heading: 0,
      speed: 0,
    };
    this.others = [...this.racers, this.player];
  }

  buildSpeedProfile() {
    const track = this.track;
    const n = track.samples;
    const step = track.totalArc / n;
    const curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = track.tans[i];
      const b = track.tans[(i + 4) % n];
      const ang = Math.acos(clamp(a.dot(b), -1, 1));
      curv[i] = ang / (step * 4);
    }
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // lateral grip budget: tighter corners force a lower speed
      v[i] = clamp(Math.sqrt(18 / Math.max(curv[i], 2.5e-3)), 9.0, 28.6);
    }
    // brake early enough for the corner ahead
    for (let pass = 0; pass < 2; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const j = (i + 1) % n;
        v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * 6.2 * step));
      }
    }
    return v;
  }

  blobShadowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(48, 48, 4, 48, 48, 46);
    g.addColorStop(0, 'rgba(0,0,0,0.5)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
    return new THREE.CanvasTexture(c);
  }

  makeRacer(team, index) {
    const root = new THREE.Group();
    root.name = `Rival_${team.id}`;
    const pivot = new THREE.Group();
    root.add(pivot);

    const geo = buildRivalGeometry(team);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    pivot.add(mesh);

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 7.0),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.5 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.06;
    shadow.renderOrder = 2;
    pivot.add(shadow);

    const markerMat = new THREE.SpriteMaterial({
      map: markerTexture(team.color),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    const marker = new THREE.Sprite(markerMat);
    marker.scale.set(0.8, 0.8, 1);
    marker.position.y = 2.39;
    root.add(marker);

    root.scale.setScalar(0.95);
    this.group.add(root);

    return {
      ...team,
      index,
      root,
      pivot,
      marker,
      markerMat,
      pos: new THREE.Vector3(),
      heading: 0,
      speed: 0,
      knock: new THREE.Vector3(),
      hint: 0,
      lastT: 0,
      tNow: 0,
      lineNow: 0,
      progress: 0,
      lap: 1,
      line: 0,
      phase: index * 1.7,
      skill: 0.97 - index * 0.024,
      bank: 0,
      pitch: 0,
      bob: Math.random() * 6.28,
      finished: false,
      finishTime: Infinity,
      contactCooldown: 0,
    };
  }

  reset(slots) {
    // the player entry always reflects the same order as the rival array
    this.racers.forEach((r, i) => {
      const slot = slots[i] || slots[slots.length - 1];
      const f = this.track.frameAt(slot.t);
      r.pos.copy(f.p).addScaledVector(f.right, slot.lateral);
      r.pos.y = f.p.y;
      r.heading = Math.atan2(f.tan.x, f.tan.z);
      r.speed = 0;
      r.knock.set(0, 0, 0);
      r.hint = Math.round(this.track.wrapT(slot.t) * this.track.samples);
      r.lastT = this.track.wrapT(slot.t);
      r.tNow = r.lastT;
      r.progress = this.track.wrapT(slot.t - this.track.finishT);
      r.lap = 1;
      r.line = slot.lateral / Math.max(1, f.halfWidth) * 0.5;
      r.lineNow = r.line;
      r.nextPad = 0;
      r.turbo = 0;
      r.deck = null;
      r.deckPitch = 0;
      r.flight = null;
      r.bank = 0;
      r.pitch = 0;
      r.finished = false;
      r.finishTime = Infinity;
      r.contactCooldown = 0;
      r.root.visible = true;
      r.root.position.copy(r.pos);
      r.root.rotation.set(0, r.heading, 0);
      r.pivot.rotation.set(-0.02, 0, 0);
    });
    this.player.progress = 0;
    this.player.finished = false;
    this.player.finishTime = Infinity;
    this.player.lap = 1;
    this.contact = 0;
    this.playerContactT = 0;
  }

  setVisible(on) {
    this.group.visible = on;
    this.spray.points.visible = on;
  }

  setPlayer({ progress, lap, pos, heading, speed, t, lateral, halfWidth }) {
    const p = this.player;
    p.progress = progress;
    p.lap = lap;
    p.pos.copy(pos);
    p.heading = heading;
    p.speed = speed;
    if (t != null) p.tNow = t;
    if (lateral != null) p.lineNow = clamp(lateral / Math.max(1, halfWidth || 10), -1, 1);
  }

  markPlayerFinished(time) {
    this.player.finished = true;
    this.player.finishTime = time;
  }

  idle(dt, time) {
    // grid idle: bob on the water, no forward motion
    this.time = time;
    for (const r of this.racers) {
      const bob = Math.sin(time * 1.6 + r.bob) * 0.03;
      r.root.position.set(r.pos.x, r.pos.y + bob, r.pos.z);
      r.root.rotation.set(0, r.heading, 0);
      r.pivot.rotation.set(-0.02, 0, Math.sin(time * 1.1 + r.bob) * 0.02);
      r.markerMat.opacity = 0.8;
    }
    this.updateSpray(dt);
  }

  update(dt, time, ctx) {
    this.time = time;
    this.contact = 0;
    const track = this.track;
    const n = track.samples;

    for (const r of this.racers) {
      const proj = track.project(r.pos, r.hint, 12);
      r.hint = proj.index;
      const hw = proj.halfWidth;

      // Own cursor per racer: a rival cannot consume the player's pad. Anyone
      // can hit it, but the front pair deliberately commits before the turn.
      r.turbo = Math.max(0, r.turbo - dt);
      const pad = this.pads[r.nextPad];
      const aheadM = pad ? (pad.t - track.finishT + r.lap - 1 - r.progress) * track.length : Infinity;
      if (pad && !r.finished && aheadM <= pad.reach) {
        if (aheadM < -pad.reach) r.nextPad++;
        else if (!r.flight && Math.abs(proj.lateral - pad.lateral) < pad.tolerance) {
          r.nextPad++;
          r.turbo = 1.8;
        }
      }
      let vTarget;
      if (r.finished) {
        vTarget = 8.5;
      } else {
        const idx = Math.floor(track.wrapT(proj.t) * n) % n;
        const gap = ctx.playerProgress - r.progress;
        // rubber band: rivals ease off a little when they pull far ahead and
        // push when the player is leading, so the pack stays a race
        let rubber = 1;
        if (gap > 0.025) rubber = 1 + Math.min(0.14, (gap - 0.025) * 1.1);
        else if (gap < -0.03) rubber = 1 - Math.min(0.12, (-gap - 0.03) * 0.8);
        const straight = THREE.MathUtils.smoothstep(this.speedProfile[idx], 20, 28);
        vTarget = this.speedProfile[idx] * r.skill * rubber + (r.turbo ? straight * 6.5 : 0);
      }

      // preferred line: gentle weave plus obstacle avoidance
      let line = clamp(r.line + Math.sin(r.phase + r.progress * 22) * 0.07, -0.55, 0.55);
      if (r.index < 2 && aheadM > 0 && aheadM < 48 && !r.finished) {
        line = THREE.MathUtils.lerp(line, pad.lateral / hw, 1 - THREE.MathUtils.smoothstep(aheadM, 24, 48));
      }
      const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
      const ahead = r.pos.clone().addScaledVector(fwd, Math.max(6, r.speed * 0.75));

      for (const rock of this.rockLines) {
        const dx = rock.x - ahead.x, dz = rock.z - ahead.z;
        if (dx * dx + dz * dz > 26 * 26) continue;
        if (Math.abs(rock.line - line) < 0.34 + rock.r / Math.max(4, rock.halfWidth)) {
          line = clamp(rock.line + (line >= rock.line ? 0.55 : -0.55), -0.66, 0.66);
        }
      }

      // keep clear of the other five boats, using last step's cached lines.
      // A boat alongside or just behind gets a wider berth so solid contact
      // does not turn a pack pass into a chain of bank scrapes.
      for (const o of this.others) {
        if (o === r) continue;
        const dT = track.deltaT(r.tNow, o.tNow);
        if (Math.abs(dT) > 0.010) continue;
        const sep = Math.abs(o.lineNow - line) * hw;
        const alongside = Math.abs(dT) < 0.0022;
        const need = alongside ? 3.1 : 2.6;
        if (sep < need) {
          // pick the side with more room rather than always pushing right/left
          const pushAway = line >= o.lineNow ? 1 : -1;
          const room = pushAway > 0 ? 1 - line : 1 + line;
          const dir2 = room > 0.22 ? pushAway : -pushAway;
          line = clamp(line + dir2 * (need - sep) / Math.max(2, hw), -0.72, 0.72);
          if (dT > 0 && dT < 0.004) vTarget = Math.min(vTarget, Math.max(9, (o.speed || 0) * 0.97));
        }
      }

      const look = 0.010 + r.speed * 0.00042;
      const aimT = track.wrapT(proj.t + look);
      const f = track.frameAt(aimT);
      const aim = f.p.clone().addScaledVector(f.right, clamp(line, -0.72, 0.72) * f.halfWidth);
      const want = Math.atan2(aim.x - r.pos.x, aim.z - r.pos.z);
      const dAng = angleDelta(r.heading, want);
      const turn = clamp(dAng * 3.4, -1.5, 1.5);
      r.heading += turn * dt;

      const accel = r.turbo > 0 ? 21 : 12.5;
      const brake = 16;
      if (r.speed < vTarget) r.speed = Math.min(vTarget, r.speed + accel * dt);
      else r.speed = Math.max(vTarget, r.speed - brake * dt);
      r.speed = clamp(r.speed, 0, 36);

      const nf = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
      r.pos.addScaledVector(nf, r.speed * dt);
      // knockback from a boat-boat hit is momentum, not a teleport: it decays
      // so a glancing rub nudges the hull and a square-on ram shoves it aside
      if (r.knock.lengthSq() > 0.0001) {
        r.pos.addScaledVector(r.knock, dt);
        r.knock.multiplyScalar(Math.exp(-dt * 2.6));
        if (r.knock.lengthSq() < 0.0004) r.knock.set(0, 0, 0);
      }

      const p2 = track.project(r.pos, r.hint, 12);
      r.hint = p2.index;
      const maxLat = p2.halfWidth - 1.3;
      if (Math.abs(p2.lateral) > maxLat) {
        const sign = Math.sign(p2.lateral);
        r.pos.copy(p2.point).addScaledVector(p2.right, sign * maxLat);
        r.speed *= Math.exp(-1.81 * dt);
      }

      this.rideSurface(r, p2.height, dt);
      const dT = track.deltaT(r.lastT, p2.t);
      r.progress += dT;
      r.lastT = p2.t;
      r.tNow = p2.t;
      r.lineNow = clamp(p2.lateral / Math.max(1, p2.halfWidth), -1, 1);
      const lap = Math.min(RACE_LAPS, 1 + Math.floor(r.progress));
      if (lap > r.lap) r.nextPad = 0;
      r.lap = lap;

      if (!r.finished && r.progress >= RACE_LAPS) {
        r.finished = true;
        r.finishTime = ctx.raceClock;
      }

      // ---- visuals
      const bob = Math.sin(time * 2.05 + r.bob) * 0.028;
      const norm = clamp(r.speed / 24.5, 0, 1.3);
      const lift = norm * 0.05;
      r.root.position.set(r.pos.x, r.pos.y + bob + lift, r.pos.z);
      r.root.rotation.set(0, r.heading, 0);
      const slope = track.slopeAt(p2.t);
      r.pitch += (Math.atan(slope) * (r.speed > 1 ? 1 : 0) - r.pitch) * Math.min(1, dt * 3);
      r.bank += (-turn * 0.075 - r.bank) * Math.min(1, dt * 5);
      r.pivot.rotation.x = -0.02 - norm * 0.06 - r.pitch * 0.85 + (r.deckPitch || 0);
      r.pivot.rotation.z = r.bank;

      const dist = r.pos.distanceTo(ctx.playerBoat.pos);
      r.markerMat.opacity = clamp(1.15 - dist / 95, 0, 0.92);
      // a rival that has slipped behind the player sits between the hull and the
      // chase camera; hide it once it is that close instead of letting it block
      // the whole screen
      const cam = ctx.camera;
      let visible = true;
      if (cam) {
        const b = ctx.playerBoat;
        const behind = (r.pos.x - b.pos.x) * Math.sin(b.heading) + (r.pos.z - b.pos.z) * Math.cos(b.heading);
        const camDist = Math.hypot(cam.position.x - r.pos.x, cam.position.z - r.pos.z);
        visible = !(behind < -0.6 && camDist < 10);
      }
      r.root.visible = visible;

      this.emitRivalSpray(r, dt, dist, visible);
    }

    // ---- boat vs boat: solid bodies, not ghosts
    // Every pair is resolved after both have moved, so a hull can never pass
    // through another hull. Boats are capsules (nose-to-transom length, half
    // beam), so a side-by-side pass along a narrow gorge separates laterally
    // while a rear-end shunt separates along the channel. The player is
    // resolved through its own velocity (a position teleport fights the
    // channel clamp and wedges the hull in the gorges); rivals carry a damped
    // knock vector instead.
    if (ctx.playerRacing || this.player) this.resolveBoatContacts(dt, ctx);

    // The contact pass runs after the per-racer visuals above, so a hull that
    // was shoved needs its mesh moved with it — otherwise it renders one
    // substep behind and the gap reads as a pass-through on screen.
    for (const r of this.racers) {
      r.root.position.x = r.pos.x;
      r.root.position.z = r.pos.z;
    }
    if (ctx.playerBoat && ctx.playerBoat.root) {
      ctx.playerBoat.root.position.x = ctx.playerBoat.pos.x;
      ctx.playerBoat.root.position.z = ctx.playerBoat.pos.z;
    }

    this.updateSpray(dt);
    this.spray.points.visible = this.group.visible;
  }

  // Carry the launch height across the lip rather than snapping a rival
  // down to the river. Match the player's 21 m/s² arcade gravity.
  rideSurface(r, waterY, dt) {
    const deck = r.flight ? null : this.track.rampSurface(r.pos);
    if (r.deck && !deck && r.speed > 7) {
      const mega = r.deck.mega && r.deck.k > 0.85;
      const vy = Math.max(2.4, r.deck.grade * r.speed);
      r.flight = { y: r.deck.y, vy: mega ? Math.max(11.2, vy * r.deck.boostKick) : vy, time: 0 };
    }
    r.deck = deck;
    if (r.flight) {
      const f = r.flight;
      f.time += dt;
      r.pos.y = f.y + f.time * (f.vy - 10.5 * f.time);
      r.deckPitch += (Math.atan2(21 * f.time - f.vy, r.speed) - r.deckPitch) * Math.min(1, dt * 4);
      if (r.pos.y > waterY) return;
      r.flight = null;
      r.pos.y = waterY;
      this.spray.burst(r.pos, 20, 5);
    }
    r.pos.y = deck ? Math.max(waterY, deck.y) : waterY;
    r.deckPitch = deck ? -deck.slope : r.deckPitch * Math.exp(-dt * 7);
  }

  // Half-length and half-beam of a boat's footprint, used for the pairwise
  // separation. Slightly under the real hull so boats can race shoulder to
  // shoulder through the tightest granite section without touching.
  static HALF_LEN = 2.9;
  static HALF_BEAM = 1.05;

  // Separating-axis overlap of two oriented boxes on the water plane.
  // Returns {depth, nx, nz} with the normal pointing from b toward a, or null.
  static boxOverlap(ax, az, ah, bx, bz, bh) {
    const L = Rivals.HALF_LEN, W = Rivals.HALF_BEAM;
    const axes = [
      [Math.sin(ah), Math.cos(ah)], [Math.cos(ah), -Math.sin(ah)],
      [Math.sin(bh), Math.cos(bh)], [Math.cos(bh), -Math.sin(bh)],
    ];
    let best = Infinity;
    let nx = 0, nz = 0;
    for (const [ux, uz] of axes) {
      // project both boxes onto this axis
      const ra = Math.abs(L * (Math.sin(ah) * ux + Math.cos(ah) * uz))
               + Math.abs(W * (Math.cos(ah) * ux - Math.sin(ah) * uz));
      const rb = Math.abs(L * (Math.sin(bh) * ux + Math.cos(bh) * uz))
               + Math.abs(W * (Math.cos(bh) * ux - Math.sin(bh) * uz));
      const d = (bx - ax) * ux + (bz - az) * uz;
      const overlap = ra + rb - Math.abs(d);
      if (overlap <= 0) return null;         // a separating axis: no contact
      if (overlap < best) {
        best = overlap;
        // normal points from b to a
        const s = d > 0 ? -1 : 1;
        nx = ux * s;
        nz = uz * s;
      }
    }
    return { depth: best, nx, nz };
  }

  resolveBoatContacts(dt, ctx) {
    const track = this.track;
    const boats = this.racers;
    const playerBoat = ctx.playerBoat;

    // rival vs rival
    for (let i = 0; i < boats.length; i++) {
      for (let j = i + 1; j < boats.length; j++) {
        const a = boats[i], b = boats[j];
        // cheap reject: hulls are < 6 m, so nothing beyond 7 m can touch
        if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) > 7) continue;
        if (Math.abs(a.pos.y - b.pos.y) > 2.2) continue;  // one is flying over the other
        const hit = Rivals.boxOverlap(a.pos.x, a.pos.z, a.heading, b.pos.x, b.pos.z, b.heading);
        if (!hit) continue;
        // split the push by mass (equal): each takes half the penetration
        const push = hit.depth * 0.5 + 0.01;
        a.pos.x += hit.nx * push; a.pos.z += hit.nz * push;
        b.pos.x -= hit.nx * push; b.pos.z -= hit.nz * push;
        // momentum: the boat being hit from behind gains speed, the hitter loses
        const aF = new THREE.Vector3(Math.sin(a.heading), 0, Math.cos(a.heading));
        const bF = new THREE.Vector3(Math.sin(b.heading), 0, Math.cos(b.heading));
        // relative closing speed along the contact normal
        const rel = (aF.x * a.speed - bF.x * b.speed) * hit.nx
                  + (aF.z * a.speed - bF.z * b.speed) * hit.nz;
        if (rel < 0) {  // approaching
          const share = Math.min(1, -rel / 14);
          a.knock.x += hit.nx * -rel * 0.45;
          a.knock.z += hit.nz * -rel * 0.45;
          b.knock.x -= hit.nx * -rel * 0.45;
          b.knock.z -= hit.nz * -rel * 0.45;
          // square-on contact scrubs speed off both
          a.speed *= 1 - 0.10 * share;
          b.speed *= 1 - 0.10 * share;
          this.contact = Math.max(this.contact, Math.min(1, -rel / 12));
        }
      }
    }

    // rival vs player
    if (!playerBoat) return;
    const pn = playerBoat.forward();
    // Several rivals can touch the player in the same substep; accumulate the
    // shove and apply it once, capped, so a scrum cannot walk the player into
    // the bank.
    let pushX = 0, pushZ = 0;
    for (const r of boats) {
      if (Math.hypot(r.pos.x - playerBoat.pos.x, r.pos.z - playerBoat.pos.z) > 7) continue;
      if (Math.abs(r.pos.y - playerBoat.pos.y) > 2.2) continue;
      const hit = Rivals.boxOverlap(
        playerBoat.pos.x, playerBoat.pos.z, playerBoat.heading,
        r.pos.x, r.pos.z, r.heading
      );
      if (!hit) continue;
      // the rival yields most of the overlap so a defended line holds
      const push = hit.depth;
      r.pos.x -= hit.nx * push * 0.85;
      r.pos.z -= hit.nz * push * 0.85;
      pushX += hit.nx * push * 0.15;
      pushZ += hit.nz * push * 0.15;

      const rF = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
      const pSpeed = playerBoat.vel.x * pn.x + playerBoat.vel.z * pn.z;
      const rel = (pSpeed * pn.x - r.speed * rF.x) * hit.nx
                + (pSpeed * pn.z - r.speed * rF.z) * hit.nz;
      if (rel < 0 && this.playerContactT <= 0) {
        // One impulse per contact, not one per substep. A deep overlap lasts
        // several substeps; applying the impulse every time compounded it into
        // a full stop (measured 85 -> 9 km/h through a single rival), which
        // read as the boat slamming into an invisible wall.
        this.playerContactT = 0.22;
        const hitMag = Math.min(7, -rel);
        r.knock.x += hit.nx * hitMag * 0.9;
        r.knock.z += hit.nz * hitMag * 0.9;
        r.speed *= 0.88;
        // the player bleeds speed through the hull and is nudged clear, but the
        // hit can never take more than about a third of the current speed
        const vLen = Math.hypot(playerBoat.vel.x, playerBoat.vel.z) || 1;
        playerBoat.vel.x += hit.nx * hitMag * 0.18;
        playerBoat.vel.z += hit.nz * hitMag * 0.18;
        const nowLen = Math.hypot(playerBoat.vel.x, playerBoat.vel.z);
        const minLen = vLen * 0.68;
        if (nowLen < minLen) {
          playerBoat.vel.x *= minLen / Math.max(nowLen, 1e-4);
          playerBoat.vel.z *= minLen / Math.max(nowLen, 1e-4);
        }
        this.contact = Math.max(this.contact, Math.min(1, -rel / 12));
        r.contactCooldown = 0.35;
        // boats hitting boats is a sound the driver should hear, once per hit
        if (this.onBoatHit) this.onBoatHit(Math.min(1, -rel / 12), hit.nx, hit.nz);
      }
    }
    this.playerContactT = Math.max(0, this.playerContactT - dt);
    if (pushX || pushZ) {
      const len = Math.hypot(pushX, pushZ);
      const cap = Math.min(1, 0.22 / len);
      playerBoat.pos.x += pushX * cap;
      playerBoat.pos.z += pushZ * cap;
    }
    // Keep everyone inside the channel after the shove, with a little slack:
    // the boat's own bank check runs before this pass, so clamping to exactly
    // its threshold would leave the hull on the line and re-scrape every frame.
    const clampToChannel = (pos, hint) => {
      const pr = track.project(pos, hint, 12);
      const maxLat = pr.halfWidth - 1.45;
      if (Math.abs(pr.lateral) > maxLat) {
        const over = pr.lateral - Math.sign(pr.lateral) * maxLat;
        pos.x -= pr.right.x * over;
        pos.z -= pr.right.z * over;
      }
    };
    clampToChannel(playerBoat.pos, playerBoat.trackHint);
    for (const r of boats) clampToChannel(r.pos, r.hint);
  }

  emitRivalSpray(r, dt, dist, visible = true) {
    if (!visible || r.flight || r.deck || dist > 55 || r.speed < 6) return;
    if (Math.random() > dt * Math.min(116, r.speed * 3.6)) return;
    const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const p = r.pos.clone().addScaledVector(fwd, -2.0);
    const side = Math.random() < 0.5 ? 1 : -1;
    p.addScaledVector(right, side * (0.5 + Math.random() * 0.4));
    p.y += 0.15;
    this.spray.emit(p, {
      x: -fwd.x * (2 + Math.random() * 3) + right.x * side,
      y: 1.0 + Math.random() * 1.6 + (r.turbo > 0 ? 1.6 : 0),
      z: -fwd.z * (2 + Math.random() * 3) + right.z * side,
    }, 0.4 + Math.random() * 0.3, 0.45 + Math.random() * 0.4);
  }

  updateSpray(dt) {
    this.spray.update(dt);
  }

  // order: finished boats by finish time, then everyone else by race distance
  standings() {
    const list = this.racers.map((r) => ({
      name: r.name,
      color: r.color,
      isPlayer: false,
      progress: r.progress,
      lap: r.lap,
      finished: r.finished,
      finishTime: r.finishTime,
      pos: r.pos,
      heading: r.heading,
      speed: r.speed,
    }));
    const p = this.player;
    list.push({
      name: p.name,
      color: p.color,
      isPlayer: true,
      progress: p.progress,
      lap: p.lap,
      finished: p.finished,
      finishTime: p.finishTime,
      pos: p.pos,
      heading: p.heading,
      speed: p.speed,
    });
    list.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    return list;
  }

  rankingIndex() {
    return this.standings().findIndex((e) => e.isPlayer);
  }
}
