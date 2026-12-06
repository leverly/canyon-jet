import * as THREE from 'three';
import { Spray } from './effects.js';
import { RACE_LAPS } from './track.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';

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
// A rival is one merged vertex-coloured mesh (~600 tris): lofted planing hull,
// cream deck, dark cockpit, driver + team helmet, engine hatch and bow number
// plate. One draw call per boat keeps a six-boat field affordable.
class Builder {
  constructor() {
    this.p = [];
    this.c = [];
  }

  vert(v, col) {
    this.p.push(v.x, v.y, v.z);
    this.c.push(col.r, col.g, col.b);
  }

  tri(a, b, c, col) {
    this.vert(a, col); this.vert(b, col); this.vert(c, col);
  }

  quad(a, b, c, d, col) {
    this.tri(a, b, c, col);
    this.tri(a, c, d, col);
  }

  box(cx, cy, cz, w, h, d, col) {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy - h / 2, y1 = cy + h / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const p = (x, y, z) => ({ x, y, z });
    this.quad(p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1), col);
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y0, z0), p(x0, y0, z0), col);
    this.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0), col);
    this.quad(p(x1, y0, z1), p(x0, y0, z1), p(x0, y1, z1), p(x1, y1, z1), col);
    this.quad(p(x0, y0, z1), p(x0, y0, z0), p(x0, y1, z0), p(x0, y1, z1), col);
    this.quad(p(x1, y0, z0), p(x1, y0, z1), p(x1, y1, z1), p(x1, y1, z0), col);
  }

  sphere(cx, cy, cz, r, col, seg = 9, rings = 6) {
    for (let j = 0; j < rings; j++) {
      const a0 = -Math.PI / 2 + (j / rings) * Math.PI;
      const a1 = -Math.PI / 2 + ((j + 1) / rings) * Math.PI;
      const y0 = Math.sin(a0) * r, rr0 = Math.cos(a0) * r;
      const y1 = Math.sin(a1) * r, rr1 = Math.cos(a1) * r;
      for (let i = 0; i < seg; i++) {
        const t0 = (i / seg) * Math.PI * 2, t1 = ((i + 1) / seg) * Math.PI * 2;
        const p = (y, rr, th) => ({ x: cx + Math.cos(th) * rr, y: cy + y, z: cz + Math.sin(th) * rr });
        this.quad(p(y0, rr0, t0), p(y0, rr0, t1), p(y1, rr1, t1), p(y1, rr1, t0), col);
      }
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}

function buildRivalGeometry(team) {
  const B = new Builder();
  const teamC = new THREE.Color(team.color);
  const accent = new THREE.Color(team.accent);
  const cream = new THREE.Color('#f2ecdc');
  const dark = new THREE.Color('#171d24');
  const carbon = new THREE.Color('#2b333c');
  const seatC = new THREE.Color('#3a2a22');
  const suit = new THREE.Color('#1b2a3a');
  const glass = new THREE.Color('#1d3542');
  const cyan = new THREE.Color('#7fe3ff');

  const N = 16;
  const Z0 = -2.78, Z1 = 2.92;
  const st = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const z = Z0 + (Z1 - Z0) * u;
    // beam: full at the transom, a small tumblehome waist, then a long
    // sharp bow — the profile that reads as a sport boat, not a pontoon
    let w;
    if (u < 0.5) {
      w = 0.86 + 0.09 * Math.sin(Math.PI * u * 1.8);
    } else {
      w = 0.9 * Math.pow(Math.max(0, 1 - (u - 0.5) / 0.5), 1.35);
    }
    w = Math.max(0.035, w);
    // keel: deep V amidships, lifting towards the bow
    const d = Math.max(0.05, 0.6 * (1 - 0.9 * Math.pow(u, 1.5)));
    // sheer: low at the transom, rising into a tall bow
    const sh = 0.38 + 0.62 * Math.pow(u, 1.55);
    st.push({ z, w, d, sh });
  }
  const section = (s, sign) => [
    { x: 0, y: -s.d, z: s.z },
    { x: sign * s.w * 0.5, y: -s.d * 0.8, z: s.z },
    { x: sign * s.w * 0.88, y: -s.d * 0.25, z: s.z },
    { x: sign * s.w, y: s.sh * 0.5, z: s.z },
    { x: sign * s.w * 0.97, y: s.sh, z: s.z },
  ];

  for (let i = 0; i < N; i++) {
    const a = st[i], b = st[i + 1];
    for (const sign of [1, -1]) {
      const A = section(a, sign), C = section(b, sign);
      for (let k = 0; k < 4; k++) {
        const col = k === 3 ? accent : teamC; // coloured sheer strake
        B.quad(A[k], A[k + 1], C[k + 1], C[k], col);
      }
    }
  }

  // deck: cream sole (matches the player's boat), cockpit cut out of the middle
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N;
    if (u > 0.26 && u < 0.62) continue; // cockpit opening
    const a = st[i], b = st[i + 1];
    const pa = section(a, 1)[4], qa = section(a, -1)[4];
    const pb = section(b, 1)[4], qb = section(b, -1)[4];
    const ca = { x: 0, y: a.sh + 0.045, z: a.z };
    const cb = { x: 0, y: b.sh + 0.045, z: b.z };
    B.quad(qa, ca, cb, qb, cream);
    B.quad(ca, pa, pb, cb, cream);
  }
  // team-coloured gunwale cap: the stripe you read at chase distance
  for (const sign of [1, -1]) {
    for (let i = 0; i < N; i++) {
      const a = st[i], b = st[i + 1];
      const wa = a.w * 0.94, wb = b.w * 0.94;
      B.quad(
        { x: sign * wa, y: a.sh + 0.055, z: a.z },
        { x: sign * wa * 0.72, y: a.sh + 0.058, z: a.z },
        { x: sign * wb * 0.72, y: b.sh + 0.058, z: b.z },
        { x: sign * wb, y: b.sh + 0.055, z: b.z }, accent
      );
    }
  }
  // cockpit: dark recessed tub with a team-coloured rim, matching the player boat
  B.box(0, 0.36, -0.5, 1.55, 0.12, 2.05, dark);
  B.box(0.80, 0.47, -0.5, 0.1, 0.12, 2.05, teamC);
  B.box(-0.80, 0.47, -0.5, 0.1, 0.12, 2.05, teamC);
  B.box(0, 0.47, 0.52, 1.7, 0.12, 0.1, accent);
  B.box(0, 0.47, -1.52, 1.7, 0.12, 0.1, accent);

  // transom
  const A0 = section(st[0], 1), Q0 = section(st[0], -1);
  for (let k = 0; k < 4; k++) B.quad(Q0[k], Q0[k + 1], A0[k + 1], A0[k], teamC);

  // cockpit sole, seat and dash sit inside the cut-out
  B.box(0, 0.32, -0.5, 1.15, 0.06, 1.7, dark);
  B.box(0, 0.46, -1.0, 0.78, 0.17, 0.52, seatC);
  B.box(0, 0.64, -1.24, 0.78, 0.36, 0.12, seatC);

  B.box(0, 0.53, 0.3, 0.9, 0.22, 0.34, carbon);
  B.quad({ x: -0.24, y: 0.53, z: 0.135 }, { x: 0.24, y: 0.53, z: 0.135 },
    { x: 0.24, y: 0.65, z: 0.135 }, { x: -0.24, y: 0.65, z: 0.135 }, cyan);
  B.quad({ x: -0.48, y: 0.58, z: 0.55 }, { x: 0.48, y: 0.58, z: 0.55 },
    { x: 0.4, y: 0.86, z: 0.45 }, { x: -0.4, y: 0.86, z: 0.45 }, glass);

  // driver: suit, shoulders, helmet with visor
  B.box(0, 0.76, -1.02, 0.4, 0.46, 0.3, suit);
  B.box(0, 0.95, -1.02, 0.46, 0.14, 0.32, suit);
  B.sphere(0, 1.08, -1.02, 0.15, teamC);
  B.quad({ x: -0.11, y: 1.01, z: -0.873 }, { x: 0.11, y: 1.01, z: -0.873 },
    { x: 0.11, y: 1.13, z: -0.873 }, { x: -0.11, y: 1.13, z: -0.873 }, dark);

  // engine hatch, also cream, with a team stripe
  B.box(0, 0.5, -2.12, 1.56, 0.16, 0.9, cream);
  B.box(0, 0.585, -2.12, 0.34, 0.02, 0.82, accent);
  B.box(0, 0.72, 1.62, 0.42, 0.02, 0.34, cream);
  B.box(0, 0.733, 1.62, 0.24, 0.02, 0.2, accent);

  // jet nozzle
  B.box(0, -0.02, -2.84, 0.34, 0.22, 0.16, carbon);

  return B.geometry();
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
  constructor({ scene, track, colliders }) {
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
      flatShading: true,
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
      v[i] = clamp(Math.sqrt(15.5 / Math.max(curv[i], 2.5e-3)), 9.0, 23.8);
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
    marker.position.y = 1.9;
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
      skill: 0.94 - index * 0.012,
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
      r.skill = 0.94 - i * 0.012;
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
        vTarget = this.speedProfile[idx] * r.skill * rubber;
      }

      // preferred line: gentle weave plus obstacle avoidance
      let line = clamp(r.line + Math.sin(r.phase + r.progress * 22) * 0.07, -0.55, 0.55);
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

      const accel = 12.5;
      const brake = 16;
      if (r.speed < vTarget) r.speed = Math.min(vTarget, r.speed + accel * dt);
      else r.speed = Math.max(vTarget, r.speed - brake * dt);
      r.speed = clamp(r.speed, 0, 27.5);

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
      r.pos.y = p2.height;
      // rivals ride the jump decks too, easing over them instead of launching
      // so the pack still reads as one race
      const deck = track.rampSurface(r.pos);
      if (deck) {
        r.pos.y = Math.max(r.pos.y, deck.y);
        r.deckPitch = -deck.slope;
      } else {
        r.deckPitch = (r.deckPitch || 0) * Math.max(0, 1 - dt * 6);
      }
      const maxLat = p2.halfWidth - 1.3;
      if (Math.abs(p2.lateral) > maxLat) {
        const sign = Math.sign(p2.lateral);
        r.pos.copy(p2.point).addScaledVector(p2.right, sign * maxLat);
        r.speed *= 0.985;
      }

      const dT = track.deltaT(r.lastT, p2.t);
      r.progress += dT;
      r.lastT = p2.t;
      r.tNow = p2.t;
      r.lineNow = clamp(p2.lateral / Math.max(1, p2.halfWidth), -1, 1);
      r.lap = Math.min(RACE_LAPS, 1 + Math.floor(r.progress));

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
    if (!visible || dist > 55 || r.speed < 6) return;
    if (Math.random() > Math.min(0.85, r.speed * 0.03)) return;
    const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const p = r.pos.clone().addScaledVector(fwd, -2.0);
    const side = Math.random() < 0.5 ? 1 : -1;
    p.addScaledVector(right, side * (0.5 + Math.random() * 0.4));
    p.y += 0.15;
    this.spray.emit(p, {
      x: -fwd.x * (2 + Math.random() * 3) + right.x * side,
      y: 1.0 + Math.random() * 1.6,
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
