import * as THREE from 'three';
import { mulberry32 } from './track.js';
import { toonMaterial, RAMP_PAINT, RAMP_SOFT } from './toon.js';

const C = (hex) => new THREE.Color(hex);

// ------------------------------------------------------------------ textures
const PAD_LENGTH = 8.6;
const PAD_WIDTH = 3.6;

function turboPadTexture(color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#092d48';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = color;
  ctx.fillRect(4, 0, 9, 256);
  ctx.fillRect(115, 0, 9, 256);

  for (let i = 0; i < 4; i++) {
    const y = 6 + i * 64;
    ctx.fillStyle = i % 2 === 0 ? color : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(22, y + 34);
    ctx.lineTo(64, y + 4);
    ctx.lineTo(106, y + 34);
    ctx.lineTo(106, y + 50);
    ctx.lineTo(64, y + 20);
    ctx.lineTo(22, y + 50);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Upright markers remain legible when the water is edge-on in chase view.
function padMarker(color, number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.strokeStyle = '#092d48';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(64, 5);
  ctx.lineTo(123, 64);
  ctx.lineTo(64, 123);
  ctx.lineTo(5, 64);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#092d48';
  ctx.textAlign = 'center';
  ctx.font = 'bold 74px sans-serif';
  ctx.fillText(number, 64, 89);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, depthWrite: false });
}

// ------------------------------------------------------------------ TrackGameplay
export class TrackGameplay {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.root = new THREE.Group();
    this.root.name = 'TrackGameplay';
    scene.add(this.root);

    this.rng = mulberry32(track.def.seed * 521 + 19);
    this.lap = 1;

    this.turboPads = [];
    this.nitroOrbs = [];
    this.shieldStars = [];
    this.speedRings = [];
    this.patrolBuoys = [];
    this.logs = [];
    this.whirlpools = [];

    this._buildTurboPads();
    this._buildNitroOrbs();
    this._buildShieldStars();
    this._buildSpeedRings();
    this._buildPatrolBuoys();
    this._buildDriftingLogs();
    this._buildWhirlpools();
  }

  _clearOfKeyPoints(t, pad = 0.022) {
    const gates = this.track.checkpointTs(4).concat([this.track.finishT, this.track.startT]);
    if (gates.some((g) => Math.abs(this.track.deltaT(g, t)) < pad)) return false;
    const ramps = this.track.rampDefs || [];
    if (ramps.some((r) => {
      const d = this.track.deltaT(r.t, t);
      return r.mega ? (d > -0.02 && d < 0.048) : Math.abs(d) < 0.028;
    })) return false;
    return true;
  }

  _hazardClear(t) {
    // Leave the whole approach open, including the outer edge of a vortex.
    const margin = 11 / this.track.length;
    if (this.track.def.flowLines?.some(([start, , end]) => t > start - margin && t < end + margin)) return false;
    const gates = this.track.checkpointTs(4).concat([this.track.finishT, this.track.startT]);
    if (gates.some((g) => Math.abs(this.track.deltaT(g, t)) < 0.022)) return false;
    const ramps = this.track.rampDefs || [];
    if (ramps.some((r) => {
      const d = this.track.deltaT(r.t, t);
      return r.mega ? (d > -0.055 && d < 0.06) : (d > -0.045 && d < 0.035);
    })) return false;
    return true;
  }

  _hazardT(t) {
    // A line can occupy all the old fallback slots. Search outwards in metre
    // steps, keeping displaced hazards apart instead of piling them up.
    const placed = [...this.patrolBuoys, ...this.logs, ...this.whirlpools];
    let nearest;
    for (let m = 0; m <= this.track.length / 2; m++) {
      for (const sign of [1, -1]) {
        const candidate = this.track.wrapT(t + sign * m / this.track.length);
        if (!this._hazardClear(candidate)) continue;
        nearest ??= candidate;
        if (placed.every(h => Math.abs(this.track.deltaT(h.t, candidate)) * this.track.length >= 8)) return candidate;
      }
    }
    return nearest ?? t;
  }

  // ---- 1. Turbo Boost Pads (水上涡轮加速带)
  _buildTurboPads() {
    const styles = ['#26f6ff', '#ffca29'].map((color, i) => ({
      mat: new THREE.MeshBasicMaterial({
        map: turboPadTexture(color), transparent: true, opacity: 0.94,
        depthWrite: false, side: THREE.DoubleSide,
      }),
      badge: padMarker(color, i + 1),
    }));
    this.turboTextures = styles.map(s => s.mat.map);
    for (const [start, from, end, to] of this.track.def.flowLines || []) {
      for (const [t, side, style] of [[start, from, styles[0]], [end, to, styles[1]]]) {
        const f = this.track.frameAt(t);
        const lateral = side * f.halfWidth;
        const pos = f.p.clone().addScaledVector(f.right, lateral);
        // Sample both rails along the actual bend/grade, with UV top downstream.
        const geo = new THREE.PlaneGeometry(PAD_WIDTH, PAD_LENGTH, 1, 6);
        const vertices = geo.attributes.position;
        for (let row = 0; row <= 6; row++) {
          const frame = this.track.frameAt(t + (0.5 - row / 6) * PAD_LENGTH / this.track.length);
          for (let col = 0; col < 2; col++) {
            const p = frame.p.clone().addScaledVector(frame.right, lateral + (col - 0.5) * PAD_WIDTH).sub(pos);
            vertices.setXYZ(row * 2 + col, p.x, p.y, p.z);
          }
        }
        const mesh = new THREE.Mesh(geo, style.mat);
        mesh.position.copy(pos);
        mesh.position.y += 0.06;
        mesh.renderOrder = 2;
        const marker = new THREE.Sprite(style.badge);
        marker.position.y = 1.85;
        marker.scale.setScalar(1.65);
        mesh.add(marker);
        this.root.add(mesh);
        this.turboPads.push({ t, lateral, pos, mesh, marker,
          reach: PAD_LENGTH / 2 + 0.2, tolerance: PAD_WIDTH / 2 + 0.5 });
      }
    }
    this.resetLines();
  }

  resetLines() {
    this._nextPad = 0;
    this._lineT = null;
    this._lineActive = false;
    for (const pad of this.turboPads) pad.marker.visible = true;
  }

  breakLine() {
    const wasActive = this._lineActive;
    this._lineActive = false;
    return wasActive;
  }

  _checkLines(boat, events) {
    if (this._nextPad >= this.turboPads.length) return;
    const proj = this.track.project(boat.pos, boat.trackHint, 12);
    // Unwrap around the start: reversing across t=0 must not spend the lap.
    const step = this._lineT === null ? 0 : this.track.deltaT(this.track.wrapT(this._lineT), proj.t);
    this._lineT = this._lineT === null ? proj.t : this._lineT + step;
    const speed = boat.vel.dot(proj.tangent);
    if (step < -1e-6 || speed < -0.1) {
      if (this.breakLine()) events.push({ type: 'lineMiss' });
      return;
    }

    // The cursor consumes both hits and misses. Even a lone second pad gives
    // turbo, but it cannot finish a broken line or be farmed by backtracking.
    while (this._nextPad < this.turboPads.length) {
      const pad = this.turboPads[this._nextPad];
      const along = (this._lineT - pad.t) * this.track.length;
      if (along < -pad.reach) break;
      const passed = along > pad.reach;
      if (!passed && (speed <= 0 || boat.airborne || Math.abs(proj.lateral - pad.lateral) >= pad.tolerance)) break;
      const second = this._nextPad % 2 === 1;
      this._nextPad++;
      pad.marker.visible = false;
      if (!passed) events.push({ type: 'turbo', x: pad.pos.x, y: pad.pos.y, z: pad.pos.z });
      if (second) {
        if (this.breakLine()) events.push({ type: passed ? 'lineMiss' : 'lineComplete' });
      } else if (!passed) {
        this._lineActive = true;
        events.push({ type: 'lineStart', side: Math.sign(this.turboPads[this._nextPad].lateral) });
      }
    }
  }

  // ---- 2. Nitro Energy Orbs (水面 + 瀑布大跳板空中能量球)
  _buildNitroOrbs() {
    const coreGeo = new THREE.OctahedronGeometry(0.75, 0);
    const ringGeo = new THREE.TorusGeometry(1.15, 0.11, 6, 18);
    const coreMat = toonMaterial({
      color: C('#3ef4ff'),
      emissive: C('#00c2ff'),
      emissiveIntensity: 0.65,
      flatShading: true,
      ramp: RAMP_PAINT,
    });
    const ringMat = toonMaterial({
      color: C('#ffe45e'),
      emissive: C('#ffae00'),
      emissiveIntensity: 0.55,
      ramp: RAMP_PAINT,
    });

    const addOrb = (pos, air = false) => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, coreMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      g.add(core, ring);
      g.position.copy(pos);
      this.root.add(g);
      this.nitroOrbs.push({
        pos: pos.clone(),
        baseY: pos.y,
        air,
        group: g,
        core,
        ring,
        respawn: 0,
        phase: this.rng() * Math.PI * 2,
      });
    };

    // 8 water-level nitro orbs along racing & risk-reward lines
    const waterSpots = [
      { t: 0.115, side: 0.25 },
      { t: 0.185, side: -0.28 },
      { t: 0.34, side: 0.22 },
      { t: 0.415, side: -0.25 },
      { t: 0.505, side: 0.22 },
      { t: 0.62, side: -0.24 },
      { t: 0.74, side: 0.28 },
      { t: 0.875, side: -0.22 },
    ];
    for (const sp of waterSpots) {
      const f = this.track.frameAt(sp.t);
      const p = f.p.clone().addScaledVector(f.right, sp.side * f.halfWidth);
      p.y += 1.35;
      addOrb(p, false);
    }

    // 4 mid-air nitro orbs suspended right along the Waterfall Mega-Ramp jump arcs!
    const megaRamps = this.track.ramps().filter((r) => r.mega);
    for (const mr of megaRamps) {
      for (const distAhead of [4.5, 11.5]) {
        const p = mr.foot.clone().addScaledVector(mr.tan, mr.length + distAhead);
        p.y = mr.foot.y + mr.rise + (distAhead < 6 ? 1.5 : 2.35);
        addOrb(p, true);
      }
    }
  }

  // ---- 3. Energy Shield Star Pickups (能量护盾星标)
  _buildShieldStars() {
    const coreGeo = new THREE.IcosahedronGeometry(0.85, 0);
    const haloGeo = new THREE.TorusGeometry(1.3, 0.13, 6, 20);
    const coreMat = toonMaterial({
      color: C('#ffd23f'),
      emissive: C('#ff9f1c'),
      emissiveIntensity: 0.7,
      flatShading: true,
      ramp: RAMP_PAINT,
    });
    const haloMat = toonMaterial({
      color: C('#7bf1a8'),
      emissive: C('#2ec4b6'),
      emissiveIntensity: 0.6,
      ramp: RAMP_PAINT,
    });

    const spots = [
      { t: 0.165, side: -0.34 },
      { t: 0.445, side: 0.34 },
      { t: 0.68, side: -0.34 },
      { t: 0.845, side: 0.34 },
    ];
    for (const sp of spots) {
      const f = this.track.frameAt(sp.t);
      const p = f.p.clone().addScaledVector(f.right, sp.side * f.halfWidth);
      p.y += 1.5;
      const g = new THREE.Group();
      const core = new THREE.Mesh(coreGeo, coreMat);
      const halo1 = new THREE.Mesh(haloGeo, haloMat);
      const halo2 = new THREE.Mesh(haloGeo, haloMat);
      halo2.rotation.x = Math.PI / 2;
      g.add(core, halo1, halo2);
      g.position.copy(p);
      this.root.add(g);
      this.shieldStars.push({
        pos: p.clone(),
        baseY: p.y,
        group: g,
        respawn: 0,
        phase: this.rng() * Math.PI * 2,
      });
    }
  }

  // ---- 4. Speed Rings (水面与空中加速光环)
  _buildSpeedRings() {
    const ringGeo = new THREE.TorusGeometry(3.1, 0.24, 8, 24);
    const mat = toonMaterial({
      color: C('#ffcf40'),
      emissive: C('#ff8800'),
      emissiveIntensity: 0.65,
      ramp: RAMP_PAINT,
    });
    const innerMat = toonMaterial({
      color: C('#56f0ff'),
      emissive: C('#00c8ff'),
      emissiveIntensity: 0.75,
      ramp: RAMP_PAINT,
    });
    const innerGeo = new THREE.TorusGeometry(2.65, 0.1, 6, 24);

    const addRing = (pos, yaw, air = false) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(ringGeo, mat));
      g.add(new THREE.Mesh(innerGeo, innerMat));
      g.position.copy(pos);
      g.rotation.y = yaw;
      this.root.add(g);
      this.speedRings.push({
        pos: pos.clone(),
        group: g,
        air,
        cooldown: 0,
        pulse: 0,
      });
    };

    // Place a giant glowing Speed Ring mid-air right past each Waterfall Mega-Ramp lip!
    for (const mr of this.track.ramps().filter((r) => r.mega)) {
      const p = mr.foot.clone().addScaledVector(mr.tan, mr.length + 7.8);
      p.y = mr.foot.y + mr.rise + 2.4;
      addRing(p, mr.yaw, true);
    }

    // Plus 4 water-skimming Speed Rings at scenic straights
    const waterRings = [
      { t: 0.195, side: 0 },
      { t: 0.48, side: 0.18 },
      { t: 0.775, side: 0 },
      { t: 0.945, side: -0.15 },
    ];
    for (const wr of waterRings) {
      const f = this.track.frameAt(wr.t);
      const p = f.p.clone().addScaledVector(f.right, wr.side * f.halfWidth);
      p.y += 2.6;
      addRing(p, Math.atan2(f.tan.x, f.tan.z), false);
    }
  }

  // ---- 5. Escalating Patrol Hazard Buoys (动态巡航警示浮雷)
  _buildPatrolBuoys() {
    const bodyGeo = new THREE.SphereGeometry(0.95, 10, 8);
    const bandGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.38, 10);
    const spikeGeo = new THREE.ConeGeometry(0.22, 0.55, 5);
    const redMat = toonMaterial({
      color: C('#ff4757'),
      emissive: C('#a81020'),
      emissiveIntensity: 0.25,
      flatShading: true,
      ramp: RAMP_PAINT,
    });
    const yellowMat = toonMaterial({
      color: C('#ffd32a'),
      emissive: C('#b8860b'),
      emissiveIntensity: 0.22,
      flatShading: true,
      ramp: RAMP_PAINT,
    });

    const candidateTs = [0.12, 0.22, 0.34, 0.41, 0.51, 0.65, 0.74, 0.87];
    candidateTs.forEach((rawT, idx) => {
      const t = this._hazardT(rawT);
      const f = this.track.frameAt(t);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyGeo, redMat));
      g.add(new THREE.Mesh(bandGeo, yellowMat));
      for (let s = 0; s < 4; s++) {
        const a = (s / 4) * Math.PI * 2;
        const sp = new THREE.Mesh(spikeGeo, yellowMat);
        sp.position.set(Math.cos(a) * 0.92, 0.35, Math.sin(a) * 0.92);
        sp.rotation.z = -Math.cos(a) * 0.8;
        sp.rotation.x = Math.sin(a) * 0.8;
        g.add(sp);
      }
      g.position.copy(f.p);
      this.root.add(g);

      const minLap = idx < 5 ? 1 : (idx < 7 ? 2 : 3);
      this.patrolBuoys.push({
        t,
        center: f.p.clone(),
        right: f.right.clone(),
        halfWidth: f.halfWidth,
        group: g,
        pos: f.p.clone(),
        radius: 1.05,
        phase: idx * 1.47,
        speed: 0.95 + (idx % 3) * 0.28,
        sweep: 0,
        spin: 0,
        minLap,
        cooldown: 0,
      });
    });
  }

  // ---- 6. Drifting Canyon Logs (漂流巨木障碍 — 可绕行或飞跃)
  _buildDriftingLogs() {
    const barkMat = toonMaterial({ color: C('#7a4b2a'), flatShading: true, ramp: RAMP_SOFT });
    const cutMat = toonMaterial({ color: C('#d8a972'), flatShading: true, ramp: RAMP_SOFT });
    const mossMat = toonMaterial({ color: C('#52b75c'), flatShading: true, ramp: RAMP_SOFT });

    const spots = [
      { t: 0.175, side: 0.28, minLap: 1 },
      { t: 0.385, side: -0.25, minLap: 1 },
      { t: 0.49, side: 0.25, minLap: 1 },
      { t: 0.715, side: -0.28, minLap: 1 },
      { t: 0.815, side: 0.24, minLap: 2 },
      { t: 0.93, side: -0.26, minLap: 3 },
    ];
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const t = this._hazardT(sp.t);
      const f = this.track.frameAt(t);
      const len = Math.min(4.6, f.halfWidth * 0.52);
      const g = new THREE.Group();

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, len, 7), barkMat);
      trunk.rotation.z = Math.PI / 2;
      g.add(trunk);

      const endCap = new THREE.CylinderGeometry(0.44, 0.44, 0.08, 7);
      endCap.rotateZ(Math.PI / 2);
      const c1 = new THREE.Mesh(endCap, cutMat);
      c1.position.x = len * 0.5;
      const c2 = new THREE.Mesh(endCap, cutMat);
      c2.position.x = -len * 0.5;
      g.add(c1, c2);

      // little green moss tuft on top so it reads as an animated river log
      const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), mossMat);
      tuft.position.set(len * 0.15, 0.45, 0);
      g.add(tuft);

      const lat = sp.side * f.halfWidth;
      const p = f.p.clone().addScaledVector(f.right, lat);
      g.position.set(p.x, p.y + 0.12, p.z);
      g.rotation.y = Math.atan2(f.tan.x, f.tan.z) + (i % 2 ? 0.22 : -0.22);
      this.root.add(g);

      this.logs.push({
        t,
        basePos: p.clone(),
        pos: p.clone(),
        right: f.right.clone(),
        halfLen: len * 0.5,
        radius: 0.85,
        group: g,
        phase: i * 1.9,
        sweep: 0,
        minLap: sp.minLap,
        cooldown: 0,
      });
    }
  }

  // ---- 7. Swirling Whirlpools (漩涡激流区)
  _buildWhirlpools() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 d = (vUv - 0.5) * 2.0;
          float r = length(d);
          if (r > 1.0) discard;
          float ang = atan(d.y, d.x);
          float swirl = sin(ang * 4.0 + r * 14.0 - uTime * 5.2) * 0.5 + 0.5;
          float band = step(0.46, swirl);
          float edge = smoothstep(1.0, 0.55, r);
          float eye = smoothstep(0.24, 0.0, r);
          vec3 col = mix(vec3(0.08, 0.42, 0.56), vec3(0.90, 0.99, 1.0), band * 0.82);
          col = mix(col, vec3(0.03, 0.16, 0.28), eye);
          float alpha = edge * (0.42 + band * 0.46 + eye * 0.3);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.whirlpoolMat = mat;

    const spots = [
      { t: 0.295, side: -0.28 },
      { t: 0.52, side: 0.3 },
      { t: 0.675, side: 0.26 },
      { t: 0.855, side: -0.28 },
    ];
    const geo = new THREE.PlaneGeometry(8.2, 8.2);
    geo.rotateX(-Math.PI / 2);

    for (const sp of spots) {
      const t = this._hazardT(sp.t);
      const f = this.track.frameAt(t);
      const p = f.p.clone().addScaledVector(f.right, sp.side * f.halfWidth);
      const tangent = f.tan.clone();
      tangent.y = this.track.slopeAt(t);
      tangent.normalize();
      const normal = new THREE.Vector3().crossVectors(f.right, tangent).normalize();
      if (normal.y < 0) normal.negate();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      mesh.position.set(p.x, p.y + 0.12, p.z);
      mesh.renderOrder = 2;
      this.root.add(mesh);
      this.whirlpools.push({
        t,
        pos: p,
        radius: 4.1,
        mesh,
      });
    }
  }

  reset() {
    this.lap = 1;
    this.resetLines();
    for (const o of this.nitroOrbs) {
      o.respawn = 0;
      o.group.visible = true;
    }
    for (const s of this.shieldStars) {
      s.respawn = 0;
      s.group.visible = true;
    }
    for (const r of this.speedRings) {
      r.cooldown = 0;
      r.pulse = 0;
      r.group.scale.setScalar(1);
    }
    for (const b of this.patrolBuoys) {
      b.cooldown = 0;
      b.sweep = 0;
      b.spin = 0;
    }
    for (const l of this.logs) {
      l.cooldown = 0;
      l.sweep = 0;
    }
  }

  setLap(lap) {
    this.lap = Math.max(1, lap);
  }

  // Returns an array of gameplay events triggered this step
  update(dt, time, boat, active) {
    const events = [];
    const lap = this.lap;

    // Scroll turbo pad chevrons & whirlpools
    for (const tex of this.turboTextures) tex.offset.y = -(time * 1.85) % 1;
    if (this.whirlpoolMat) this.whirlpoolMat.uniforms.uTime.value = time;
    if (active) this._checkLines(boat, events);

    // 2. Animate & check Nitro Orbs (water + mid-air)
    for (const orb of this.nitroOrbs) {
      if (orb.respawn > 0) {
        orb.respawn = Math.max(0, orb.respawn - dt);
        if (orb.respawn === 0) orb.group.visible = true;
        continue;
      }
      orb.group.position.y = orb.baseY + Math.sin(time * 2.8 + orb.phase) * 0.28;
      orb.core.rotation.y = time * 2.4 + orb.phase;
      orb.ring.rotation.x = time * 1.9 + orb.phase;
      orb.ring.rotation.y = time * 1.4;
      if (!active) continue;
      const d = boat.pos.distanceTo(orb.group.position);
      if (d < (orb.air ? 3.5 : 2.65)) {
        orb.respawn = 8.0;
        orb.group.visible = false;
        events.push({
          type: 'nitro',
          air: orb.air || boat.airY > 1.2,
          x: orb.group.position.x,
          y: orb.group.position.y,
          z: orb.group.position.z,
        });
      }
    }

    // 3. Animate & check Shield Star Pickups
    for (const st of this.shieldStars) {
      if (st.respawn > 0) {
        st.respawn = Math.max(0, st.respawn - dt);
        if (st.respawn === 0) st.group.visible = true;
        continue;
      }
      st.group.position.y = st.baseY + Math.sin(time * 2.4 + st.phase) * 0.3;
      st.group.rotation.y = time * 2.0 + st.phase;
      if (!active) continue;
      if (boat.pos.distanceTo(st.group.position) < 2.85) {
        st.respawn = 12.0;
        st.group.visible = false;
        events.push({ type: 'shield', x: st.group.position.x, y: st.group.position.y, z: st.group.position.z });
      }
    }

    // 4. Animate & check Speed Rings
    for (const r of this.speedRings) {
      r.cooldown = Math.max(0, r.cooldown - dt);
      if (r.pulse > 0) {
        r.pulse = Math.max(0, r.pulse - dt * 2.2);
        r.group.scale.setScalar(1 + r.pulse * 0.35);
      }
      r.group.rotation.z = Math.sin(time * 1.5) * 0.08;
      if (!active || r.cooldown > 0) continue;
      if (boat.pos.distanceTo(r.pos) < 3.7) {
        r.cooldown = 2.4;
        r.pulse = 1;
        events.push({ type: 'ring', air: r.air || boat.airY > 1.2, x: r.pos.x, y: r.pos.y, z: r.pos.z });
      }
    }

    // 5. Escalating Patrol Hazard Buoys (speed & count scale with lap 1 -> 2 -> 3)
    const patrolMul = lap === 1 ? 1.0 : lap === 2 ? 1.45 : 1.9;
    const sweepScale = lap === 1 ? 0.48 : lap === 2 ? 0.58 : 0.66;
    for (const b of this.patrolBuoys) {
      const enabled = lap >= b.minLap;
      b.group.visible = enabled;
      if (!enabled) continue;
      b.cooldown = Math.max(0, b.cooldown - dt);
      b.sweep = (b.sweep || 0) + dt * b.speed * patrolMul;
      const lat = Math.sin(b.sweep + b.phase) * (b.halfWidth * sweepScale);
      b.pos.copy(b.center).addScaledVector(b.right, lat);
      b.pos.y = b.center.y + 0.15 + Math.sin(time * 3.6 + b.phase) * 0.14;
      b.group.position.copy(b.pos);
      b.spin += dt * 2.2 * patrolMul;
      b.group.rotation.y = b.spin + b.phase;

      if (!active || b.cooldown > 0 || boat.airY > 1.35) continue;
      const distXZ = Math.hypot(boat.pos.x - b.pos.x, boat.pos.z - b.pos.z);
      if (distXZ < b.radius + boat.RADIUS) {
        b.cooldown = 1.4;
        events.push({ type: 'hazard', kind: 'buoy', x: b.pos.x, y: b.pos.y, z: b.pos.z });
      }
    }

    // 6. Drifting Canyon Logs (jumpable if airY > 0.95)
    const logDriftMul = lap === 1 ? 1.0 : lap === 2 ? 1.35 : 1.75;
    for (const l of this.logs) {
      const enabled = lap >= l.minLap;
      l.group.visible = enabled;
      if (!enabled) continue;
      l.cooldown = Math.max(0, l.cooldown - dt);
      l.sweep += dt * 0.85 * logDriftMul;
      const sway = Math.sin(l.sweep + l.phase) * 1.45;
      l.pos.copy(l.basePos).addScaledVector(l.right, sway);
      l.pos.y = l.basePos.y + 0.12 + Math.sin(time * 2.4 + l.phase) * 0.08;
      l.group.position.copy(l.pos);
      l.group.rotation.z = Math.sin(time * 1.8 + l.phase) * 0.06;

      if (!active || l.cooldown > 0 || boat.airY > 0.95) continue;
      const distXZ = Math.hypot(boat.pos.x - l.pos.x, boat.pos.z - l.pos.z);
      if (distXZ < l.halfLen * 0.85 + boat.RADIUS * 0.65) {
        l.cooldown = 1.3;
        events.push({ type: 'hazard', kind: 'log', x: l.pos.x, y: l.pos.y, z: l.pos.z });
      }
    }

    // 7. Swirling Whirlpools (pulls boat inward & slows unless boosting)
    const pullMul = lap === 1 ? 1.0 : lap === 2 ? 1.3 : 1.6;
    for (const wp of this.whirlpools) {
      if (!active || boat.airborne) continue;
      const dx = wp.pos.x - boat.pos.x;
      const dz = wp.pos.z - boat.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < wp.radius && dist > 0.25) {
        const k = 1 - dist / wp.radius;
        const resisting = boat.boosting || boat.turboTimer > 0 || boat.shieldTimer > 0;
        const strength = (resisting ? 2.2 : 9.5) * k * pullMul;
        boat.vel.x += (dx / dist) * strength * dt;
        boat.vel.z += (dz / dist) * strength * dt;
        if (!resisting) {
          boat.vel.multiplyScalar(Math.exp(-1.15 * k * dt));
        }
        events.push({ type: 'whirlpool', intensity: k });
      }
    }

    return events;
  }
}
