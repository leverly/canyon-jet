import * as THREE from 'three';
import { RACE_LAPS } from './track.js';
import { gridSlots, FIELD_SIZE } from './rivals.js';

export const CHECKPOINTS = 4; // per lap
const BEST_KEY = 'sandstone-rapids-best-v3';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Game {
  constructor({ scene, camera, renderer, track, boat, gates, spray, wake, audio, hud, colliders, sun, rivals, minimap, gameplay }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.track = track;
    this.boat = boat;
    this.gates = gates;
    this.spray = spray;
    this.wake = wake;
    this.audio = audio;
    this.hud = hud;
    this.colliders = colliders;
    this.sun = sun;
    this.rivals = rivals;
    this.minimap = minimap;
    this.gameplay = gameplay || null;
    this.combo = 1;
    this.comboTimer = 0;
    this.pickups = 0;
    this.stunts = 0;
    this.lines = 0;
    this.jumps = 0;
    this.sprayBudget = 0;
    this.rank = FIELD_SIZE;
    this.finalRank = null;
    this.raceClock = 0;
    this.playerProgress = 0;
    this.minimapTimer = 0;
    this.boardTimer = 0;
    this.grid = gridSlots(track);
    this.playerSlot = this.grid[FIELD_SIZE - 1];

    this.mode = 'title';
    this.prevMode = null;
    this.raceTime = this.track.lapSeconds * RACE_LAPS;
    this.timeLeft = this.raceTime;
    this.score = 0;
    this.lap = 1;
    this.gatesCleared = 0;
    this.gatesThisLap = 0;
    this.nextGate = 0;
    this.streak = 0;
    this.prevSign = null;
    this.finishPrevSign = null;
    this.countdownT = 0;
    this.lastCount = null;
    this.shake = 0;
    this.time = 0;
    this.scrapeTimer = 0;
    this.best = this.loadBest();
    this.lookSmooth = new THREE.Vector3();
    this.chaseAnchor = new THREE.Vector3();
    this.chaseTravel = new THREE.Vector3();
    this.transom = new THREE.Vector3();
    this.cameraInited = false;
    // C cycles these. Keep the name short: the toast only shows for a moment.
    this.camModes = [
      { id: 'chase', label: '追尾视角', fov: 49 },
      { id: 'wide', label: '远景视角', fov: 56 },
      { id: 'helm', label: '驾驶视角', fov: 62 },
      { id: 'fp', label: '第一人称', fov: 72 },
    ];
    this.camMode = 0;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.stats = { frames: 0, accum: 0, avgMs: 0, worstMs: 0 };
    this.collisions = 0;
    this.bankHits = 0;
    this.finishReason = null;
    this.lapTimes = [];
    this.lapStartClock = 0;
    this.clock = 0;
    this.stuckT = 0;

    this.boat.reset(this.playerSlot.t, this.playerSlot.lateral);
    this.placeField();
    if (this.rivals) {
      // boat-vs-boat hits get their own dull knock plus a spray burst, so a
      // rival shove reads differently from a rock strike
      this.rivals.onBoatHit = (power, nx, nz) => {
        this.audio.bump(power);
        this.shake = Math.max(this.shake, 0.16 + power * 0.3);
        this.spray.burst(
          new THREE.Vector3(this.boat.pos.x - nx * 2.4, this.boat.pos.y + 0.2, this.boat.pos.z - nz * 2.4),
          14 + Math.round(power * 18), 3 + power * 2
        );
      };
    }
    this.hud.setGates(0, CHECKPOINTS * RACE_LAPS);
    this.hud.setLap(1, RACE_LAPS);
    this.hud.setScore(0);
    this.hud.setTime(this.raceTime);
    this.hud.setSpeed(0);
    this.hud.setBoost(1);
    this.hud.setPosition(FIELD_SIZE, FIELD_SIZE);
    this.snapCamera();
  }

  // Grid the full six-boat field: rivals in the five forward slots, the player
  // at the back. Progress is measured from the start/finish line.
  placeField() {
    const slots = this.grid;
    const playerSlot = this.playerSlot;
    this.boat.reset(playerSlot.t, playerSlot.lateral);
    if (this.rivals) this.rivals.reset(slots.slice(0, FIELD_SIZE - 1));
    const proj = this.track.project(this.boat.pos, this.boat.trackHint);
    this.playerT = proj.t;
    this.playerProgress = this.track.wrapT(proj.t - this.track.finishT);
    if (this.rivals) {
      this.rivals.setPlayer({
        progress: this.playerProgress,
        lap: 1,
        pos: this.boat.pos,
        heading: this.boat.heading,
        speed: 0,
        t: proj.t,
        lateral: proj.lateral,
        halfWidth: proj.halfWidth,
      });
    }
  }

  bestKey() {
    return `${BEST_KEY}-${this.track.id}`;
  }

  loadBest() {
    try {
      return Number(localStorage.getItem(this.bestKey()) || 0) || 0;
    } catch (e) {
      return 0;
    }
  }

  saveBest(v) {
    try {
      localStorage.setItem(this.bestKey(), String(Math.round(v)));
    } catch (e) { /* private mode */ }
  }

  showTitle() {
    this.mode = 'title';
    this.hud.showTitle(this.best, this.track.name);
    this.hud.hide();
  }

  begin() {
    if (this.mode !== 'title') return;
    this.audio.unlock();
    this.hud.hideTitle();
    this.hud.show();
    this.restartRun();
  }

  restartRun() {
    this.boat.reset(this.playerSlot.t, this.playerSlot.lateral);
    this.mode = 'countdown';
    this.collisions = 0;
    this.bankHits = 0;
    this.hud.setLine();
    this.raceTime = this.track.lapSeconds * RACE_LAPS;
    this.timeLeft = this.raceTime;
    this.score = 0;
    this.lap = 1;
    this.lapProgress = 0;
    this.gatesCleared = 0;
    this.gatesThisLap = 0;
    this.nextGate = 0;
    this.streak = 0;
    this.prevSign = null;
    this.finishPrevSign = null;
    this.countdownT = 3.0;
    this.lastCount = null;
    this.shake = 0;
    this.scrapeTimer = 0;
    this.finishReason = null;
    this.lapTimes = [];
    this.lapStartClock = 0;
    this.clock = 0;
    this.raceClock = 0;
    this.stuckT = 0;
    this.rank = FIELD_SIZE;
    this.finalRank = null;
    this.photoMode = false;
    this.photoCam = false;
    this.combo = 1;
    this.comboTimer = 0;
    this.pickups = 0;
    this.stunts = 0;
    this.lines = 0;
    this.jumps = 0;
    this.sprayBudget = 0;
    if (this.gameplay) this.gameplay.reset();
    if (this.rivals) this.rivals.setVisible(true);
    if (this.minimap) { this.minimap.show(true); this.minimap.resetReadout(); }
    this.placeField();
    this.wake.reset();
    for (let i = 0; i < this.spray.count; i++) this.spray.life[i] = 0;
    this.gates.forEach((g) => {
      g.pulse = 0;
      g.banner.scale.set(1, 1, 1);
    });
    this.hud.hideResults();
    this.hud.showPause(false);
    this.hud.setGates(0, CHECKPOINTS * RACE_LAPS);
    this.hud.setLap(1, RACE_LAPS);
    this.hud.setScore(0);
    this.hud.setTime(this.raceTime);
    this.hud.setSpeed(0);
    this.hud.setBoost(1);
    this.hud.setCombo(1);
    this.hud.setPower({});
    this.hud.setPosition(FIELD_SIZE, FIELD_SIZE);
    this.hud.setCountdown('3');
    this.hud.toast('READY  ·  6 BOATS  ·  3 LAPS', false);
    this.snapCamera();
    this.audio.countdown(3);
  }

  pause() {
    if (this.mode !== 'running' && this.mode !== 'countdown') return;
    this.prevMode = this.mode;
    this.mode = 'paused';
    this.hud.showPause(true);
    this.audio.update({ active: false });
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = this.prevMode || 'running';
    this.prevMode = null;
    this.hud.showPause(false);
  }

  togglePause() {
    if (this.mode === 'paused') this.resume();
    else this.pause();
  }

  // Put the hull back on the racing line at its current position on the lap.
  // This is a recovery, not a restart: score, lap, checkpoints, nitro and the
  // clock all keep running. Used by R and by the anti-stuck watchdog.
  recoverToTrack(kind = 'manual') {
    if (this.mode !== 'running' && this.mode !== 'countdown' && this.mode !== 'paused') return false;
    const proj = this.track.project(this.boat.pos, this.boat.trackHint, 8);
    this.boat.recenter(proj.t, 0);
    this.boat.trackHint = proj.index;
    this.playerT = proj.t;
    // re-seed the crossing tests so the teleport cannot count as a gate/finish
    this.prevSign = null;
    this.finishPrevSign = null;
    this.stuckT = 0;
    this.shake = 0;
    this.lastRecovery = kind;
    this.gameplay?.breakLine();
    this.hud.setLine();
    this.wake.reset(); // do not streak the trail across the lateral snap
    this.hud.toast(kind === 'auto' ? 'AUTO RECOVERY  ·  BACK ON LINE' : 'RESET  ·  BACK ON LINE', false);
    this.audio.tone(420, 0.16, 'triangle', 0.06);
    this.snapCamera();
    return true;
  }

  updateSun() {
    if (!this.sun) return;
    const fwd = this.boat.forward();
    const tx = this.boat.pos.x + fwd.x * 20;
    const tz = this.boat.pos.z + fwd.z * 20;
    this.sun.target.position.set(tx, this.boat.pos.y, tz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sun.userData.sunDir, 170);
    this.sun.target.updateMatrixWorld();
  }

  update(dt, time) {
    this.time = time;
    this.updateSun();
    this.stats.frames++;
    this.stats.accum += dt;
    if (this.stats.accum > 0.5) {
      this.stats.avgMs = (this.stats.accum / this.stats.frames) * 1000;
      this.stats.frames = 0;
      this.stats.accum = 0;
    }

    this.animateGates(dt);

    if (this.mode === 'paused') {
      this.updateCamera(dt);
      this.hud.tickScore(dt);
      return;
    }

    if (this.mode === 'countdown') {
      this.countdownT -= dt;
      const n = Math.ceil(this.countdownT);
      if (n !== this.lastCount && n > 0) {
        this.lastCount = n;
        this.hud.setCountdown(String(n));
        this.audio.countdown(n);
      }
      if (this.countdownT <= 0) {
        this.mode = 'running';
        this.hud.setCountdown('GO!');
        this.hud.toast('GO!', false);
        this.audio.countdown(0);
        setTimeout(() => {
          if (this.mode === 'running') this.hud.setCountdown(null);
        }, 420);
      }
    }

    if (this.mode === 'running') {
      this.clock += dt;
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.hud.setTime(this.timeLeft);
      if (this.timeLeft <= 0) {
        this.finish('time');
      }
    }

    const active = this.mode === 'running';
    if (active) this.hud.tickLine(dt);
    const info = this.boat.update(dt, time, this.colliders, active);
    this.handleEvents(info, dt);

    if (this.gameplay) {
      this.gameplay.setLap(this.lap);
      const gEvents = this.gameplay.update(dt, time, this.boat, active && !this.photoMode);
      if (gEvents.length) this.handleGameplayEvents(gEvents);
    }
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0 && this.combo > 1) {
        this.combo = 1;
        this.hud.setCombo(1);
      }
    }

    // continuous race distance: wired to the projected lap parameter so the
    // rank readout keeps working even before the checkpoints are cleared
    if (active) {
      if (this.playerT != null) {
        const dT = this.track.deltaT(this.playerT, info.proj.t);
        if (Math.abs(dT) < 0.25) this.playerProgress += dT;
      }
      this.playerT = info.proj.t;
    }

    // anti-stuck watchdog: throttle is held but the hull is actually pinned
    // (rock + bank wedge) and makes no headway for a couple of seconds. Velocity
    // alone cannot detect this - the clamp can zero out displacement while
    // normSpeed still reads full throttle - so measure the real step length.
    if (active) {
      const moved = this.boat.pos.distanceTo(this.boat.prevPos);
      const wants = this.boat.input.throttle > 0;
      if (wants && moved < 0.006) this.stuckT += dt;
      else this.stuckT = Math.max(0, this.stuckT - dt * 2);
      if (this.stuckT > 2.2) this.recoverToTrack('auto');
    } else {
      this.stuckT = 0;
    }

    if (this.rivals || this.minimap) {
      this.updateField(dt, time, active, info);
    }

    if (active) {
      if (!this.photoMode) this.checkProgress(info.proj);
      const intensity = this.waterDrive();
      const wet = !info.airborne && !info.onRamp;
      if (intensity > 0.1 && info.speed > 3) {
        const stern = this.boat.stern();
        const right = this.boat.right();
        this.emitSpray(info, dt, stern, right);
        this.wake.push(stern, right, intensity, dt);
      } else {
        this.wake.detach();
      }
      this.audio.update({
        speedNorm: Math.min(1, info.normSpeed),
        throttle: this.boat.throttleSmooth,
        boost: info.boosting || this.boat.turboTimer > 0,
        wet, carve: Math.abs(this.boat.steerSmooth),
        active: true,
      });
    } else {
      this.wake.detach();
      this.audio.update({ speedNorm: 0, throttle: 0, active: false });
    }

    this.spray.update(dt);
    this.wake.update(dt);
    this.updateCamera(dt);

    if (info.boosting && !this.wasBoosting && this.audio.ctx && this.audio.ctx.currentTime - this.audio.lastBoostSay > 3.5) {
      this.audio.lastBoostSay = this.audio.ctx.currentTime;
      this.audio.say('boost', 0.55);
    }
    this.wasBoosting = info.boosting;

    if (this.photoMode) {
      this.timeLeft = this.raceTime;
      this.score = 24850;
      this.hud.setTime(this.raceTime);
      this.hud.setScore(24850);
      this.hud.setSpeed(32);
      this.hud.setBoost(1);
      this.hud.setCombo(1);
      this.hud.setPower({});
    } else {
      this.hud.setSpeed(this.boat.speedKmh());
      this.hud.setBoost(this.boat.nitro);
      this.hud.setPower({ shield: this.boat.shieldTimer, turbo: this.boat.turboTimer });
    }
    this.hud.tickScore(dt);
  }

  // ---------------------------------------------------------------- the field
  // Rivals only drive once the lights go green; on the grid they idle with the
  // player so the six-boat line-up reads clearly. The minimap redraws at ~20 Hz
  // and always uses the newest standings.
  updateField(dt, time, active, info) {
    const rivals = this.rivals;
    // the race clock keeps running after the player finishes so the rivals'
    // finishing order stays strictly ordered
    if (this.mode === 'running' || this.mode === 'finished') this.raceClock += dt;

    if (rivals) {
      rivals.setPlayer({
        progress: this.playerProgress,
        lap: this.lap,
        pos: this.boat.pos,
        heading: this.boat.heading,
        speed: this.boat.speedKmh() / 3.6,
        t: this.playerT,
        lateral: info ? info.proj.lateral : null,
        halfWidth: info ? info.proj.halfWidth : 10,
      });
      // rivals keep racing behind the results card so the pack resolves its
      // own finishing order; the player's distance is frozen for scoring
      if (active || this.mode === 'finished') {
        rivals.update(dt, time, {
          playerBoat: this.boat,
          playerProgress: this.playerProgress,
          raceClock: this.raceClock,
          playerRacing: active,
          camera: this.camera,
        });
        if (active && rivals.contact > 0.12) {
          this.shake = Math.max(this.shake, 0.18 + rivals.contact * 0.4);
          if (rivals.contact > 0.5) this.audio.tone(90, 0.12, 'sine', 0.05);
        }
      } else {
        rivals.idle(dt, time);
      }
    }

    // rank + leaderboard + minimap
    if (this.mode === 'finished' && this.finalRank == null) {
      this.finalRank = this.rank;
    }
    if (rivals) {
      const board = rivals.standings();
      const idx = board.findIndex((e) => e.isPlayer);
      if (idx >= 0) {
        const r = idx + 1;
        const prev = this.rank;
        // once the player is parked on the results card the finishing order is
        // settled: keep showing the rank captured at the line
        if (this.mode !== 'finished') this.rank = r;
        if (this.mode === 'running' && r !== prev && prev !== FIELD_SIZE && r < prev) {
          const passed = board[idx + 1];
          this.hud.toast(`P${r}  ·  PASSED ${passed ? passed.name : 'RIVAL'}`, false);
          this.audio.tone(520, 0.12, 'triangle', 0.05);
        }
        this.hud.setPosition(this.mode === 'finished' ? (this.finalRank || this.rank) : r, FIELD_SIZE);
        this.boardTimer -= dt;
        if (this.boardTimer <= 0) {
          this.boardTimer = 0.16;
          this.hud.setBoard(board, idx);
        }
      }
    } else {
      this.hud.setPosition(1, 1);
    }

    if (this.minimap && this.mode !== 'title' && !this.photoMode) {
      this.minimapTimer -= dt;
      if (this.minimapTimer <= 0) {
        this.minimapTimer = 0.05;
        const board = rivals ? rivals.standings() : null;
        this.minimap.draw({
          boat: this.boat,
          standings: board || [{
            name: 'YOU', color: '#f3e3b4', isPlayer: true, pos: this.boat.pos, speed: this.boat.speedKmh() / 3.6,
          }],
          playerIndex: board ? board.findIndex((e) => e.isPlayer) : 0,
          totalLaps: RACE_LAPS,
          nextGateT: this.nextGate < this.gates.length ? this.gates[this.nextGate].t : null,
        });
      }
    }
  }

  handleEvents(info, dt) {
    for (const ev of info.events) {
      if (ev.type === 'rock') {
        this.collisions++;
        this.combo = 1;
        this.comboTimer = 0;
        this.hud.setCombo(1);
        this.timeLeft = Math.max(0, this.timeLeft - 1.6);
        this.shake = Math.max(this.shake, 0.7);
        this.spray.burst(new THREE.Vector3(ev.x, (ev.y || 0) + 0.2, ev.z), 42, 7);
        this.audio.crash();
        this.hud.toast('IMPACT  −1.6s  ·  R TO RESET', true);
        this.hud.setTime(this.timeLeft);
      } else if (ev.type === 'shieldBlock') {
        this.shake = Math.max(this.shake, 0.25);
        this.spray.burst(new THREE.Vector3(ev.x, (ev.y || 0) + 0.4, ev.z), 28, 6);
        this.audio.shieldBlock();
        this.hud.toast('SHIELD BLOCKED IMPACT!', false);
      } else if (ev.type === 'bank') {
        this.bankHits++;
        this.shake = Math.max(this.shake, 0.22);
        this.spray.emit(
          new THREE.Vector3(ev.x, this.boat.pos.y + 0.2, ev.z),
          { x: -ev.side * 2, y: 2.4, z: 1.2 },
          0.6,
          0.9
        );
        if (this.scrapeTimer <= 0) {
          this.audio.scrape();
          this.scrapeTimer = 0.18;
        }
      } else if (ev.type === 'launch') {
        this.jumps++;
        this.shake = Math.max(this.shake, ev.mega ? 0.36 : 0.24);
        this.spray.burst(new THREE.Vector3(ev.x, this.boat.pos.y + 0.1, ev.z), ev.mega ? 44 : 26, ev.mega ? 7 : 5);
        if (ev.mega) {
          this.hud.toast('WATERFALL MEGA JUMP!', false);
          this.audio.megaLaunch();
        } else {
          this.hud.toast('AIRBORNE', false);
          this.audio.tone(300, 0.16, 'triangle', 0.06);
        }
      } else if (ev.type === 'land') {
        const power = ev.power || 0.7;
        this.shake = Math.max(this.shake, 0.3 + power * 0.35);
        this.spray.burst(new THREE.Vector3(ev.x, this.boat.pos.y + 0.15, ev.z), 40 + Math.round(power * 30), 6 + power * 3);
        this.audio.tone(95, 0.22, 'sine', 0.09 + power * 0.05);
        if (ev.mega || (ev.airTime && ev.airTime >= 0.75)) {
          this.audio.stuntLand();
          if (this.mode === 'running') {
            this.stunts++;
            this.bumpCombo();
            const pts = Math.round((ev.mega ? 850 : 450) * this.combo);
            this.score += pts;
            this.boat.refillNitro(0.18);
            this.hud.setScore(this.score);
            this.hud.flashScore();
            this.hud.toast(ev.mega ? `MEGA LANDING!  +${pts}` : `STUNT AIR  +${pts}`, false);
          }
        }
      }
    }
    this.scrapeTimer -= dt;
  }

  bumpCombo() {
    this.combo = Math.min(5, this.combo + 1);
    this.comboTimer = 8.0;
    this.hud.setCombo(this.combo);
  }

  handleGameplayEvents(events) {
    for (const ev of events) {
      if (ev.type === 'turbo') {
        this.pickups++;
        this.bumpCombo();
        const pts = 400 * this.combo;
        this.score += pts;
        this.boat.triggerTurbo(1.8, 9.0);
        this.boat.refillNitro(0.16);
        this.shake = Math.max(this.shake, 0.22);
        this.spray.burst(new THREE.Vector3(ev.x, ev.y + 0.3, ev.z), 28, 6);
        this.audio.turbo();
        this.hud.setScore(this.score);
        this.hud.flashScore();
        this.hud.toast(`TURBO SURGE!  +${pts}`, false);
      } else if (ev.type === 'lineStart') {
        // The track's positive lateral axis points left in the chase view.
        const lane = ev.side > 0 ? '↖ 左线' : ev.side < 0 ? '右线 ↗' : '↑ 中线';
        this.hud.setLine(`1 / 2　下一段　${lane}`);
      } else if (ev.type === 'lineComplete') {
        this.lines++;
        this.score += 1200;
        this.boat.refillNitro(0.30);
        this.hud.setScore(this.score);
        this.hud.setLine('连线成功　+1,200　氮气补给', 1.6, 'complete');
        this.audio.tone(1568, 0.28, 'sine', 0.08, 0.18);
      } else if (ev.type === 'lineMiss') {
        this.hud.setLine('连线中断', 0.85, 'miss');
      } else if (ev.type === 'nitro') {
        this.pickups++;
        this.bumpCombo();
        const pts = (ev.air ? 1000 : 350) * this.combo;
        this.score += pts;
        this.boat.refillNitro(0.42);
        this.spray.burst(new THREE.Vector3(ev.x, ev.y, ev.z), 22, 5);
        this.audio.pickup(ev.air);
        this.hud.setScore(this.score);
        this.hud.flashScore();
        this.hud.toast(ev.air ? `AIR NITRO GRAB!  +${pts}` : `NITRO ORB  +${pts}`, false);
      } else if (ev.type === 'shield') {
        this.pickups++;
        this.bumpCombo();
        const pts = 500 * this.combo;
        this.score += pts;
        this.boat.activateShield(6.5);
        this.audio.shield();
        this.hud.setScore(this.score);
        this.hud.flashScore();
        this.hud.toast(`ENERGY SHIELD ACTIVE!  +${pts}`, false);
      } else if (ev.type === 'ring') {
        this.pickups++;
        this.bumpCombo();
        const pts = (ev.air ? 1200 : 600) * this.combo;
        this.score += pts;
        this.boat.triggerTurbo(1.6, 8.5);
        this.boat.refillNitro(0.32);
        this.shake = Math.max(this.shake, 0.24);
        this.audio.turbo();
        this.hud.setScore(this.score);
        this.hud.flashScore();
        this.hud.toast(ev.air ? `SKY RING BOOST!  +${pts}` : `SPEED RING!  +${pts}`, false);
      } else if (ev.type === 'hazard') {
        if (this.boat.consumeShield()) {
          this.shake = Math.max(this.shake, 0.25);
          this.spray.burst(new THREE.Vector3(ev.x, ev.y + 0.3, ev.z), 26, 6);
          this.audio.shieldBlock();
          this.hud.toast('SHIELD SMASHED HAZARD!', false);
        } else {
          this.collisions++;
          this.combo = 1;
          this.comboTimer = 0;
          this.hud.setCombo(1);
          this.boat.vel.multiplyScalar(0.58);
          this.timeLeft = Math.max(0, this.timeLeft - 1.2);
          this.shake = Math.max(this.shake, 0.62);
          this.spray.burst(new THREE.Vector3(ev.x, ev.y + 0.3, ev.z), 36, 7);
          this.audio.crash();
          const label = ev.kind === 'log' ? 'LOG HIT' : 'BUOY HIT';
          this.hud.toast(`${label}  −1.2s`, true);
          this.hud.setTime(this.timeLeft);
        }
      }
    }
  }

  checkProgress(proj) {
    const boat = this.boat;
    // ---- start/finish line: only counts once every checkpoint is taken
    const ff = this.track.frameAt(this.track.finishT);
    const frel = boat.pos.clone().sub(ff.p);
    const fsigned = frel.dot(ff.tan);
    const flateral = frel.dot(ff.right);
    if (this.finishPrevSign === null || this.finishPrevSign === undefined) this.finishPrevSign = fsigned;
    const crossedFinish = this.finishPrevSign < 0 && fsigned >= 0;
    this.finishPrevSign = fsigned;

    if (crossedFinish && Math.abs(flateral) <= ff.halfWidth + 1.2) {
      if (this.gatesThisLap >= CHECKPOINTS) {
        this.completeLap();
      } else if (this.gatesThisLap > 0 || this.lap > 1) {
        this.hud.toast(`LAP NOT COUNTED — ${this.gatesThisLap}/${CHECKPOINTS} CHECKPOINTS`, true);
        this.audio.tone(220, 0.25, 'square', 0.07);
      }
    }

    // ---- next checkpoint only, keeps the order strict
    if (this.nextGate >= this.gates.length) return;
    const g = this.gates[this.nextGate];
    const rel = boat.pos.clone().sub(g.point);
    const signed = rel.dot(g.tangent);
    const lateral = rel.dot(g.right);
    if (this.prevSign === null) this.prevSign = signed;
    if (this.prevSign < 0 && signed >= 0) {
      if (Math.abs(lateral) <= g.halfWidth - 0.9) {
        this.passGate(g);
      } else {
        this.hud.toast('MISSED CHECKPOINT — TURN BACK', true);
        this.audio.tone(240, 0.22, 'square', 0.08);
        this.prevSign = null;
        return;
      }
    }
    this.prevSign = signed;
  }

  passGate(g) {
    g.pulse = 1;
    const speedBonus = Math.round(700 * Math.min(1, this.boat.normSpeed));
    const gateScore = 2400 + speedBonus + this.streak * 250;
    this.score += gateScore;
    this.streak += 1;
    this.gatesCleared += 1;
    this.gatesThisLap += 1;
    this.timeLeft = Math.min(this.raceTime, this.timeLeft + 3.2);
    this.boat.nitro = Math.min(1, this.boat.nitro + 0.25);
    this.prevSign = null;
    this.nextGate += 1;

    this.hud.setGates(this.gatesCleared, CHECKPOINTS * RACE_LAPS);
    this.hud.setScore(this.score);
    this.hud.flashScore();
    if (this.gatesThisLap >= CHECKPOINTS) {
      this.hud.toast(`CHECKPOINT ${CHECKPOINTS}/${CHECKPOINTS}   +3s   ·   CROSS THE LINE`);
    } else {
      this.hud.toast(`CHECKPOINT ${this.gatesThisLap}/${CHECKPOINTS}   +3s`);
    }
    this.audio.chime();
    if (this.gatesThisLap % 2 === 1) this.audio.say('checkpoint', 0.75);
    this.hud.setTime(this.timeLeft);
  }

  completeLap() {
    const lapTime = Math.max(0, this.clock - this.lapStartClock);
    this.lapTimes.push(lapTime);
    this.lapStartClock = this.clock;
    this.score += 6000 + Math.round(this.timeLeft * 8);
    this.hud.setScore(this.score);
    this.audio.chime();
    this.audio.tone(660, 0.4, 'triangle', 0.1);

    if (this.lap >= RACE_LAPS) {
      this.gatesCleared = CHECKPOINTS * RACE_LAPS;
      this.hud.setGates(this.gatesCleared, CHECKPOINTS * RACE_LAPS);
      this.finish('finish');
      return;
    }

    this.lap += 1;
    this.gameplay?.resetLines();
    this.hud.setLine();
    this.gatesThisLap = 0;
    this.nextGate = 0;
    this.prevSign = null;
    this.finishPrevSign = null;
    this.hud.setLap(this.lap, RACE_LAPS);
    this.hud.setGates(this.gatesCleared, CHECKPOINTS * RACE_LAPS);
    this.hud.toast(this.lap === RACE_LAPS
      ? `FINAL LAP!  ·  MAX RAPIDS & HAZARDS`
      : `LAP ${this.lap}/${RACE_LAPS}  ·  HAZARDS ESCALATED!`);
    if (this.lap === RACE_LAPS) this.audio.say('final_gate', 0.85);
    this.gates.forEach((g) => { g.pulse = 0; });
    this.hud.flashScore();
  }

  finish(reason) {
    if (this.mode === 'finished') return;
    this.mode = 'finished';
    this.finishReason = reason;
    if (reason === 'finish') {
      this.score += Math.round(this.timeLeft * 120) + 3000;
      if (this.rivals) {
        this.rivals.markPlayerFinished(this.raceClock);
        const rank = this.rivals.rankingIndex() + 1;
        this.rank = rank;
        this.finalRank = rank;
        this.score += (FIELD_SIZE - rank) * 900;
      }
      this.audio.finish(this.score > this.best);
    } else {
      this.audio.timeUp();
    }
    if (this.finalRank == null) this.finalRank = this.rank;
    const prevBest = this.best;
    if (this.score > this.best) {
      this.best = this.score;
      this.saveBest(this.best);
    }
    this.hud.setCountdown(null);
    this.hud.setScore(this.score);
    this.hud.setGates(this.gatesCleared, CHECKPOINTS * RACE_LAPS);
    this.hud.setPosition(this.finalRank, FIELD_SIZE);
    let resultBoard = null;
    if (this.rivals) {
      // rivals carry on to the line after the player; snapshot the order at the
      // moment of the finish so the card matches the captured rank
      const board = this.rivals.standings();
      const idx = board.findIndex((e) => e.isPlayer);
      if (idx >= 0) board[idx].finishTime = this.raceClock;
      resultBoard = board;
    }
    this.hud.setLine();
    this.hud.showResults({
      lines: this.lines,
      reason,
      score: this.score,
      timeLeft: this.timeLeft,
      gates: this.gatesCleared,
      laps: reason === 'finish' ? RACE_LAPS : Math.max(0, this.lap - 1),
      lap: this.lap,
      lapTimes: this.lapTimes,
      totalLaps: RACE_LAPS,
      totalGates: CHECKPOINTS * RACE_LAPS,
      rank: this.finalRank,
      field: FIELD_SIZE,
      board: resultBoard,
      best: Math.max(prevBest, this.best),
    });
    this.audio.update({ active: false });
    this.boat.input.throttle = 0;
  }

  waterDrive() {
    const b = this.boat;
    if (b.airborne || b.onRamp) return 0;
    return clamp01(b.normSpeed * (b.boosting || b.turboTimer > 0 ? 1.3 : 1));
  }

  emitSpray(info, dt, stern, right) {
    const norm = Math.min(1, info.normSpeed);
    const fwd = this.boat.forward();
    const turn = this.boat.steerSmooth * norm;
    const surge = info.boosting || this.boat.turboTimer > 0;
    // Budget in droplets/second, not droplets/physics step. The loaded outside
    // chine throws a wider, taller fan than the inside of the turn.
    this.sprayBudget += dt * norm * (400 + (surge ? 220 : 0) + Math.abs(turn) * 110);
    for (; this.sprayBudget >= 1; this.sprayBudget--) {
      const side = Math.random() < 0.5 - turn * 0.24 ? 1 : -1;
      const load = Math.max(0, -side * turn);
      const p = stern.clone().addScaledVector(right, side * (0.55 + Math.random() * 0.45));
      p.y += 0.12 + Math.random() * 0.15;
      const back = 2.5 + Math.random() * 4.5;
      const out = side * (1 + Math.random() * 2 + load * 4);
      const v = {
        x: -fwd.x * back + right.x * out,
        y: 1.2 + Math.random() * 2.4 + (surge ? 1.2 : 0) + load * 1.9,
        z: -fwd.z * back + right.z * out,
      };
      this.spray.emit(p, v, 0.55 + Math.random() * 0.5, 0.55 + Math.random() * 0.85);
    }
    if (norm > 0.55 && Math.random() < dt * 42) {
      const bow = this.boat.pos.clone().addScaledVector(fwd, 1.9);
      bow.y = info.proj.height + info.slope * 1.9 + 0.1;
      for (const side of [-1, 1]) {
        const v = {
          x: right.x * side * 3.2 + fwd.x * 1.5,
          y: 1.6 + Math.random() * 1.6,
          z: right.z * side * 3.2 + fwd.z * 1.5,
        };
        this.spray.emit(bow.clone().addScaledVector(right, side * 0.8), v, 0.5, 0.6);
      }
    }
  }

  animateGates(dt) {
    for (const g of this.gates) {
      if (g.pulse > 0) {
        g.pulse = Math.max(0, g.pulse - dt * 1.5);
        const s = 1 + g.pulse * 0.08;
        g.banner.scale.set(s, 1 + g.pulse * 0.5, 1);
      }
    }
  }

  cycleCamera() {
    return this.setCamera((this.camMode + 1) % this.camModes.length);
  }

  setCamera(i) {
    this.camMode = ((i | 0) % this.camModes.length + this.camModes.length) % this.camModes.length;
    // snap the new view into place instead of easing across the canyon, which
    // would read as a swoop every time the player taps C
    this.cameraInited = false;
    if (this.hud) this.hud.toast(`CAMERA · ${this.camModes[this.camMode].label}`, false);
    return this.camModes[this.camMode];
  }

  cameraTargets() {
    const mode = this.camModes[this.camMode].id;
    const fwd = this.boat.forward();
    const right = this.boat.right();
    const baseY = this.boat.pos.y;
    const norm = Math.min(1.2, this.boat.normSpeed);
    const boost = this.boat.boostLift;
    // first person: the eye is a point on the hull, at the helm seat and just
    // ahead of the driver's head mesh, so pitch, bank and bob all come straight
    // from the pivot matrix — an offset built from fwd/right cannot follow a
    // ramp and the deck slides into the frame.
    if (mode === 'fp') {
      const pivot = this.boat.pivot;
      pivot.updateWorldMatrix(true, false);
      // local units: helm is the starboard seat (+x), eyes level with the crew
      const desired = pivot.localToWorld(new THREE.Vector3(0.31, 1.53, -0.27));
      // the planing squat is the hull deliberately nosing up at speed; at full
      // throttle it would stare at the cliffs, so only a third of it is kept.
      // Ramp and slope pitch are followed whole.
      const planePitch = -0.02 - Math.min(1, norm) * 0.075 - boost * 0.035;
      const lookPitch = (pivot.rotation.x - planePitch) + planePitch * 0.35;
      const dist = 14 + norm * 6;
      const look = desired.clone().addScaledVector(fwd, dist);
      look.y = desired.y - Math.sin(lookPitch) * dist - dist * 0.035;
      return { desired, look };
    }
    let dist, height, lateral, lookAhead, lookY;
    if (mode === 'wide') {
      // pulled back and up: the whole channel, both walls and the next gate
      dist = 13.2 + norm * 2.0 + boost * 1.2;
      height = 6.4 + norm * 0.8;
      lateral = 0.4;
      lookAhead = 10.5 + norm * 2.6;
      lookY = 2.2;
    } else if (mode === 'helm') {
      // over the windscreen, eye roughly where the driver's head is: high
      // enough to clear the roll bar, forward enough to see the bow
      dist = -1.7;
      height = 2.05;
      lateral = 0;
      lookAhead = 16 + norm * 4;
      lookY = 1.1;
    } else {
      // A low rear three-quarter view, just off the wake. Keep the boat left
      // of centre to give the bow and the next bend room on screen.
      dist = 6.55 + norm * 0.35 + boost * 0.22;
      height = 1.72 - dist * this.boat.pitchSmooth * 0.85;
      lateral = -1.90 - this.boat.steerSmooth * 0.46;
      lookAhead = 1.55;
      lookY = 0.59 + lookAhead * this.boat.pitchSmooth;
      // Lift smoothly at the jump, and move away from the ramp on a side pass.
      // Start lifting before the foot and settle only once the eye is past it.
      for (const r of this.track.ramps()) {
        const dx = this.boat.pos.x - r.foot.x, dz = this.boat.pos.z - r.foot.z;
        const along = dx * r.tan.x + dz * r.tan.z;
        if (along < -12 || along > r.length + 18) continue;
        const side = dx * r.right.x + dz * r.right.z;
        const across = Math.abs(side);
        const near = 1 - THREE.MathUtils.smoothstep(across - r.width / 2, 1.5, 5);
        const over = THREE.MathUtils.smoothstep(along, -12, r.length - 2)
          * (1 - THREE.MathUtils.smoothstep(along, r.length + 7, r.length + 18));
        const skim = THREE.MathUtils.smoothstep(across / r.width, 0.24, 0.48);
        if (side * lateral < 0) lateral *= 1 - near * over * skim;
        const lift = near * over * Math.max(0, r.foot.y + r.rise + 1.4 - baseY - height);
        height += lift;
        lookY += lift * 0.14;
      }
    }
    let desired;
    if (mode === 'wide') {
      // Anchor the wide eye to the TRACK, not to the hull's heading. Straight
      // back along the heading is a chord across a bend, and on a tight one it
      // put the camera 13 m into the canyon wall. Walking back along the
      // centreline keeps the eye in the channel however the boat is pointing.
      const proj = this.track.project(this.boat.pos, this.boat.trackHint, 12);
      const backT = this.track.wrapT(proj.t - dist / this.track.totalArc);
      const f = this.track.frameAt(backT);
      desired = f.p.clone().addScaledVector(f.right, lateral);
      desired.y = f.height + height;
    } else {
      desired = this.boat.pos.clone().addScaledVector(fwd, -dist);
      desired.y = baseY + height;
      desired.addScaledVector(right, lateral);
    }
    // safety net for the chase/wide views on a hairpin: never let the eye leave
    // the water lane, and never let it drop under the surface it is flying over.
    // The helm eye is bolted to the hull, which the hull's own channel clamp
    // already keeps inside the lane — nudging it would slide the seat sideways.
    if (mode !== 'helm') {
      const cp = this.track.project(desired, this.boat.trackHint, 40);
      const room = Math.max(2.4, cp.halfWidth - 1.5);
      if (Math.abs(cp.lateral) > room) {
        const over = cp.lateral - Math.sign(cp.lateral) * room;
        desired.x -= cp.right.x * over;
        desired.z -= cp.right.z * over;
      }
      desired.y = Math.max(desired.y, cp.height + 0.8);
    }
    const look = this.boat.pos.clone().addScaledVector(fwd, lookAhead);
    look.y = baseY + lookY;
    if (mode === 'chase') look.addScaledVector(right, 0.06);

    // cinematic fly-in: orbit from a low front three-quarter to the chase position
    const introW = mode === 'helm' || mode === 'fp' ? 0 : this.mode === 'title' ? 0.9 : this.mode === 'countdown' ? THREE.MathUtils.clamp(this.countdownT / 3.0, 0, 1) : 0;
    if (introW > 0.001) {
      const w = Math.pow(introW, 0.85);
      const chaseAngle = Math.atan2(desired.x - this.boat.pos.x, desired.z - this.boat.pos.z);
      const introAngle = this.boat.heading + 3.92;
      let da = chaseAngle - introAngle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = introAngle + da * (1 - w);
      const introDist = 10.6;
      const chaseDist = Math.hypot(desired.x - this.boat.pos.x, desired.z - this.boat.pos.z);
      const distOut = introDist * w + chaseDist * (1 - w);
      const h = 1.5 * w + height * (1 - w);
      desired.set(
        this.boat.pos.x + Math.sin(ang) * distOut,
        baseY + h,
        this.boat.pos.z + Math.cos(ang) * distOut
      );
      const introLook = this.boat.pos.clone();
      introLook.y = baseY + 1.05;
      look.lerp(introLook, w);
    }
    return { desired, look };
  }

  snapCamera() {
    if (this.camera.view?.enabled) this.camera.clearViewOffset();
    const { desired, look } = this.cameraTargets();
    this.chaseAnchor.copy(this.boat.pos);
    this.camera.position.copy(desired);
    this.lookSmooth.copy(look);
    this.camera.lookAt(this.lookSmooth);
    this.camera.fov = this.camModes[this.camMode].fov;
    this.camera.updateProjectionMatrix();
  }

  // Frame the actual crew in the free half of the track picker, not a still.
  showGridBoat() {
    const w = window.innerWidth, h = window.innerHeight;
    const stacked = w <= 760;
    const angle = this.boat.heading - 0.92 + (this.reduceMotion ? 0 : 0.085 * Math.sin(this.time * 0.42));
    const camera = this.camera;
    const dist = 6.2;
    camera.position.copy(this.boat.pos);
    camera.position.x += Math.sin(angle) * dist;
    camera.position.z += Math.cos(angle) * dist;
    camera.position.y += 2.55;
    this.lookSmooth.copy(this.boat.pos);
    this.lookSmooth.y += 0.78;
    camera.lookAt(this.lookSmooth);
    const frameWidth = stacked ? 6.5 : 11.7;
    camera.fov = 2 * Math.atan(frameWidth * h / (2 * dist * w)) * 180 / Math.PI;
    camera.setViewOffset(w, h, stacked ? 0 : -w * 0.235, stacked ? h * 0.335 : -h * 0.035, w, h);
  }

  updateCamera(dt) {
    this.boat.setFirstPerson(!this.photoCam && this.camModes[this.camMode].id === 'fp');
    if (this.mode === 'title') {
      this.showGridBoat();
      return;
    }
    if (this.photoCam) {
      const p = this.photoCamParams || { dist: 9.8, height: 3.3, lateral: -1.6, lookAhead: 6.8, lookY: 2.25 };
      const fwd = this.boat.forward();
      const right = this.boat.right();
      const baseY = this.boat.pos.y;
      const desired = this.boat.pos.clone().addScaledVector(fwd, -p.dist).addScaledVector(right, p.lateral);
      desired.y = baseY + p.height;
      const look = this.boat.pos.clone().addScaledVector(fwd, p.lookAhead);
      look.y = baseY + p.lookY;
      const a = 1 - Math.exp(-dt * 12);
      this.camera.position.lerp(desired, a);
      this.lookSmooth.lerp(look, a);
      this.camera.lookAt(this.lookSmooth);
      this.camera.fov += (58 - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
      this.camera.rotation.z += this.boat.bankRoll * 0.4;
      return;
    }
    if (!this.cameraInited) {
      this.snapCamera();
      this.cameraInited = true;
    }
    const mode = this.camModes[this.camMode].id;
    // the helm and first-person eyes are bolted to the hull: anything slower
    // than this reads as the seat sliding under the player
    const rigid = mode === 'helm' || mode === 'fp';
    const firstPerson = mode === 'fp';
    const { desired, look } = this.cameraTargets();
    // the first-person eye IS a point on the hull: an eased camera lags half a
    // metre behind a ramp launch and the bow deck swallows the frame. Only the
    // look direction is damped, to soften the hull's bob on the horizon.
    const a = firstPerson ? 1 : 1 - Math.exp(-dt * (rigid ? 16 : 4.2));
    if (mode === 'chase') {
      // Dampen orbit, not travel. World-space lag used to add as much as
      // ten metres of camera distance at speed and shrink the boat away.
      const travel = this.chaseTravel.subVectors(this.boat.pos, this.chaseAnchor);
      this.camera.position.add(travel);
      this.lookSmooth.add(travel);
      this.chaseAnchor.copy(this.boat.pos);
    }
    this.camera.position.lerp(desired, a);
    if (mode === 'chase') {
      const lane = this.track.project(this.camera.position, this.boat.trackHint, 28);
      const limit = Math.max(2.2, lane.halfWidth - 1.05);
      const over = lane.lateral - THREE.MathUtils.clamp(lane.lateral, -limit, limit);
      this.camera.position.addScaledVector(lane.right, -over);
      this.camera.position.y = Math.max(this.camera.position.y, lane.height + 0.9);
    }
    this.lookSmooth.lerp(look, 1 - Math.exp(-dt * (firstPerson ? 24 : rigid ? 16 : 5.4)));
    this.camera.lookAt(this.lookSmooth);

    const norm = Math.min(1.2, this.boat.normSpeed);
    const portrait = mode === 'chase' ? 1 - THREE.MathUtils.smoothstep(this.camera.aspect, 0.42, 1.1) : 0;
    const baseFov = this.camModes[this.camMode].fov + portrait * 28;
    const surge = this.boat.boosting || this.boat.turboTimer > 0;
    const fovTarget = this.reduceMotion ? baseFov : baseFov
      + norm * (firstPerson ? 6 : rigid ? 5 : mode === 'wide' ? 7 : 4) + (surge ? (mode === 'chase' ? 2.5 : 4) : 0);
    this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 3.2);
    this.camera.updateProjectionMatrix();

    // Pitch up at a jump can put the transom below the screen. Bound the
    // camera-space angle to both aft corners without moving the eye or FOV.
    if (mode === 'chase') {
      this.boat.pivot.updateWorldMatrix(true, false);
      this.camera.updateMatrixWorld();
      const safe = THREE.MathUtils.degToRad(this.camera.fov * 0.42);
      let down = 0;
      for (let side = -1; side <= 1; side += 2) {
        const p = this.transom.set(side * 0.91, 0, -3.08)
          .applyMatrix4(this.boat.pivot.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
        down = Math.max(down, Math.atan2(-p.y, -p.z) - safe);
      }
      if (down > 0) this.camera.rotateX(-Math.min(down, 0.23));
    }

    this.shake = Math.max(0, this.shake - dt * 1.7);
    if (this.reduceMotion) return;
    // One small, continuous heave instead of independent random rotations on
    // every physics step. Keep the horizon stable in both cockpit cameras.
    if (!rigid && this.shake > 0) {
      this.camera.rotation.x += Math.sin(this.clock * 28) * this.shake * 0.005;
    }
    // the hull's roll is the main source of sideways camera sway; on the helm
    // view it belongs (the seat really does lean), but gentler so it does not
    // turn every bank into a screen tilt
    this.camera.rotation.z += this.boat.bankRoll * (firstPerson ? 0.75 : rigid ? 0.35 : 0.55);
  }

  // Read-only snapshot used by the automated playtest driver.
  snapshot() {
    const proj = this.track.project(this.boat.pos, this.boat.trackHint, 16);
    const next = this.gates[Math.min(this.nextGate, this.gates.length - 1)];
    return {
      mode: this.mode,
      countdownT: this.countdownT,
      simTime: this.time,
      timeLeft: this.timeLeft,
      raceTime: this.raceTime,
      score: this.score,
      lap: this.lap,
      laps: RACE_LAPS,
      lapTimes: this.lapTimes.slice(),
      gatesCleared: this.gatesCleared,
      gatesThisLap: this.gatesThisLap,
      nextGate: this.nextGate,
      gateCount: this.gates.length,
      streak: this.streak,
      collisions: this.collisions,
      bankHits: this.bankHits,
      best: this.best,
      pos: { x: this.boat.pos.x, y: this.boat.pos.y, z: this.boat.pos.z },
      heading: this.boat.heading,
      speedKmh: this.boat.speedKmh(),
      normSpeed: this.boat.normSpeed,
      airborne: this.boat.airborne,
      airY: this.boat.airY,
      jumps: this.jumps,
      lines: this.lines,
      nitro: this.boat.nitro,
      boosting: this.boosting,
      t: proj.t,
      lateral: proj.lateral,
      halfWidth: proj.halfWidth,
      nextGatePos: next ? { x: next.point.x, z: next.point.z } : null,
      nextGateT: next ? next.t : null,
      finishReason: this.finishReason,
      trackId: this.track.id,
      rank: this.rank,
      finalRank: this.finalRank,
      field: FIELD_SIZE,
      playerProgress: this.playerProgress,
      raceClock: this.raceClock,
      boats: this.rivals ? this.rivals.standings().map((e) => ({
        name: e.name,
        isPlayer: e.isPlayer,
        progress: +e.progress.toFixed(4),
        lap: e.lap,
        finished: e.finished,
        kmh: Math.round(e.speed * 3.6),
      })) : [],
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      avgFrameMs: this.stats.avgMs,
    };
  }

  aimPoint(deltaT = 0.018) {
    const proj = this.track.project(this.boat.pos, this.boat.trackHint, 16);
    const t = this.track.wrapT(proj.t + deltaT);
    const p = this.track.pointAt(t);
    return { x: p.x, z: p.z, y: p.y, t };
  }
}
