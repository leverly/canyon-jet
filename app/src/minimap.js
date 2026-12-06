import * as THREE from 'three';

// ------------------------------------------------------------------ minimap
// NFS-style circuit map: the whole track is flattened into a disc, north-up,
// with a live dot for every one of the six boats. The player is an arrow that
// carries its heading; the current checkpoint blinks on the rim when it is off
// the visible loop.

const PANEL = 236;

export class Minimap {
  constructor(track) {
    this.track = track;
    this.canvas = document.getElementById('minimap');
    this.root = document.getElementById('minimap-panel');
    this.rankLine = document.getElementById('minimap-rank');
    this.gapLine = document.getElementById('minimap-gap');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.size = Math.max(150, Math.min(PANEL, Math.round(window.innerHeight * 0.3)));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.canvas) {
      this.canvas.width = Math.round(this.size * this.dpr);
      this.canvas.height = Math.round(this.size * this.dpr);
      this.canvas.style.width = `${this.size}px`;
      this.canvas.style.height = `${this.size}px`;
    }
    if (this.root) this.root.style.width = `${this.size + 20}px`;

    // world -> disc transform, fitted once from the centreline's extents
    const n = track.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const p = track.pts[i];
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const pad = 22;
    const span = Math.max(maxX - minX, maxZ - minZ);
    this.span = Math.max(1, span);
    this.scale = (this.size - pad * 2) / this.span;
    this.midX = (minX + maxX) / 2;
    this.midZ = (minZ + maxZ) / 2;

    // decimated centreline in map space
    this.line = [];
    const step = Math.max(1, Math.floor(n / 140));
    for (let i = 0; i < n; i += step) {
      const p = track.pts[i];
      this.line.push({ x: this.mx(p.x), y: this.mz(p.z) });
    }
    this.line.push(this.line[0]);

    // right vectors for the checkpoint ticks
    this.finish = track.frameAt(track.finishT);
    this.lastRank = -1;
    this.lastGap = null;
    this.arrow = 0;

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const size = Math.max(150, Math.min(PANEL, Math.round(window.innerHeight * 0.3)));
    if (size === this.size) return;
    this.size = size;
    if (this.canvas) {
      this.canvas.width = Math.round(size * this.dpr);
      this.canvas.height = Math.round(size * this.dpr);
      this.canvas.style.width = `${size}px`;
      this.canvas.style.height = `${size}px`;
    }
    if (this.root) this.root.style.width = `${size + 20}px`;
    this.scale = (size - 22 * 2) / Math.max(1, this.span);
  }

  show(on) {
    if (this.root) this.root.classList.toggle('hidden', !on);
  }

  resetReadout() {
    this.lastRank = -1;
    this.lastGap = null;
  }

  mx(x) { return this.size / 2 + (x - this.midX) * this.scale; }
  mz(z) { return this.size / 2 + (z - this.midZ) * this.scale; }

  draw(state) {
    const ctx = this.ctx;
    if (!ctx) return;
    const want = Math.round(Math.min(PANEL, Math.max(150, window.innerHeight * 0.3)));
    if (Math.abs(this.size - want) > 4) this.resize();
    const { boat, standings, playerIndex } = state;
    const S = this.size;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S * this.dpr, S * this.dpr);
    ctx.scale(this.dpr, this.dpr);

    // ---------------------------------------------------------------- disc
    const disc = S / 2 - 4;
    const bg = ctx.createRadialGradient(S / 2, S / 2 - 8, 12, S / 2, S / 2, disc);
    bg.addColorStop(0, 'rgba(12, 46, 51, 0.9)');
    bg.addColorStop(1, 'rgba(4, 18, 22, 0.88)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, disc, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(143, 224, 208, 0.3)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, disc - 2, 0, Math.PI * 2);
    ctx.clip();

    // faint compass rings
    ctx.strokeStyle = 'rgba(143, 224, 208, 0.07)';
    ctx.lineWidth = 1;
    for (const rr of [0.36, 0.68]) {
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, disc * rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ---------------------------------------------------------------- route
    const line = this.line;
    const drawPath = (width, color, dash) => {
      ctx.beginPath();
      ctx.setLineDash(dash || []);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.moveTo(line[0].x, line[0].y);
      for (let i = 1; i < line.length; i++) ctx.lineTo(line[i].x, line[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawPath(14, 'rgba(0, 0, 0, 0.34)');
    drawPath(10.5, 'rgba(232, 240, 236, 0.16)');
    drawPath(4.5, 'rgba(143, 224, 208, 0.55)');
    drawPath(1.4, 'rgba(242, 251, 247, 0.34)');

    // start/finish tick
    const fx = this.mx(this.finish.p.x);
    const fz = this.mz(this.finish.p.z);
    const frx = this.finish.right.x * this.scale;
    const frz = this.finish.right.z * this.scale;
    const frLen = Math.hypot(frx, frz) || 1;
    const nx = frx / frLen, nz = frz / frLen;
    ctx.strokeStyle = 'rgba(243, 227, 180, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(fx - nx * 8, fz - nz * 8);
    ctx.lineTo(fx + nx * 8, fz + nz * 8);
    ctx.stroke();

    // next checkpoint: pulsing ring, clamped on the rim when off-loop
    if (state.nextGateT != null) {
      const g = this.track.frameAt(state.nextGateT);
      let gx = this.mx(g.p.x), gz = this.mz(g.p.z);
      let onRim = false;
      const dx = gx - S / 2, dz = gz - S / 2;
      const dd = Math.hypot(dx, dz);
      const rim = disc - 13;
      if (dd > rim) {
        gx = S / 2 + (dx / dd) * rim;
        gz = S / 2 + (dz / dd) * rim;
        onRim = true;
      }
      const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 260);
      ctx.fillStyle = onRim ? `rgba(232, 112, 58, ${0.85})` : `rgba(232, 112, 58, ${0.65 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(gx, gz, onRim ? 3.6 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 236, 205, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gx, gz, onRim ? 6.4 : 7.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // ---------------------------------------------------------------- boats
    // rivals first, player on top
    for (const s of standings) {
      if (s.isPlayer) continue;
      const x = this.mx(s.pos.x), y = this.mz(s.pos.z);
      const d = Math.hypot(s.pos.x - boat.pos.x, s.pos.z - boat.pos.z);
      const r = d < 16 ? 5.4 : 4.4;
      ctx.beginPath();
      ctx.arc(x, y, r + 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(3, 14, 18, 0.85)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      // thin heading tick so the dot reads as a boat, not a bead
      const hx = Math.sin(s.heading), hz = Math.cos(s.heading);
      ctx.strokeStyle = 'rgba(6, 24, 29, 0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + hx * r * 1.8, y + hz * r * 1.8);
      ctx.stroke();
    }

    // player arrow at its true position, rotated to the heading
    const px = this.mx(boat.pos.x), pz = this.mz(boat.pos.z);
    const heading = boat.heading;
    const ang = Math.atan2(Math.sin(heading), Math.cos(heading));
    const glow = ctx.createRadialGradient(px, pz, 1, px, pz, 15);
    glow.addColorStop(0, 'rgba(243, 227, 180, 0.5)');
    glow.addColorStop(1, 'rgba(243, 227, 180, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, pz, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 7.4);
    ctx.lineTo(5.2, -5.4);
    ctx.lineTo(0, -2.5);
    ctx.lineTo(-5.2, -5.4);
    ctx.closePath();
    ctx.fillStyle = '#fff6dc';
    ctx.fill();
    ctx.strokeStyle = 'rgba(14, 59, 63, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // clip

    // north marker
    ctx.fillStyle = 'rgba(242, 251, 247, 0.55)';
    ctx.font = '700 9px "Avenir Next Condensed", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', S / 2, 13);

    // ---------------------------------------------------------------- readout
    if (this.rankLine) {
      const rank = playerIndex + 1;
      if (rank !== this.lastRank) {
        this.lastRank = rank;
        this.rankLine.innerHTML = `<b>${rank}</b><span>/${standings.length}</span>`;
        this.rankLine.classList.toggle('lead', rank === 1);
      }
    }
    if (this.gapLine) {
      const me = standings[playerIndex];
      let text = '—';
      if (playerIndex === 0) {
        const next = standings[1];
        const dp = next ? (me.progress - next.progress) * this.track.totalArc : 0;
        text = `LEAD ${Math.max(0, Math.round(dp))}m`;
      } else {
        const ahead = standings[playerIndex - 1];
        const dp = ahead.progress - me.progress;
        if (dp >= 1) {
          text = `+${Math.floor(dp)} LAP${dp >= 2 ? 'S' : ''}`;
        } else {
          const v = Math.max(8, (me.speed + ahead.speed) / 2);
          text = `+${(dp * this.track.totalArc / v).toFixed(1)}s`;
        }
      }
      if (text !== this.lastGap) {
        this.lastGap = text;
        this.gapLine.textContent = text;
        this.gapLine.classList.toggle('lead', playerIndex === 0);
      }
    }
  }
}
