// Synthesised adaptive score + SFX + pre-rendered neural announcer.
// No external audio files except the edge-tts voice lines in assets/voice.
const VOICE = {
  count_3: './assets/voice/count_3.mp3',
  count_2: './assets/voice/count_2.mp3',
  count_1: './assets/voice/count_1.mp3',
  go: './assets/voice/go.mp3',
  checkpoint: './assets/voice/checkpoint.mp3',
  final_gate: './assets/voice/final_gate.mp3',
  timeup: './assets/voice/timeup.mp3',
  finish: './assets/voice/finish.mp3',
  newbest: './assets/voice/newbest.mp3',
  boost: './assets/voice/boost.mp3',
};

const CHORDS = [
  { root: 146.83, notes: [1, 1.2, 1.5, 2] },       // D minor
  { root: 116.54, notes: [1, 1.26, 1.5, 2] },      // Bb major
  { root: 87.31, notes: [1, 1.26, 1.5, 2] },       // F
  { root: 130.81, notes: [1, 1.26, 1.5, 2.02] },   // C
];

export class AudioBus {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.intensity = 0;
    this.targetIntensity = 0;
    this.voices = {};
    this.voicesReady = false;
    this.nextBar = 0;
    this.nextBeat = 0;
    this.nextBird = 0;
    this.lastBoostSay = -9;
  }

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      return;
    }
    const ctx = this.ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.62;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 18;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.006;
    this.comp.release.value = 0.24;
    this.master.connect(this.comp).connect(ctx.destination);

    // hall reverb from a generated impulse
    this.reverb = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const n = Math.random() * 2 - 1;
        d[i] = n * Math.pow(1 - i / irLen, 2.6);
      }
    }
    this.reverb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.34;
    this.reverb.connect(this.wet).connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.55;
    this.musicBus.connect(this.master);
    this.musicBus.connect(this.reverb);

    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = 0.95;
    this.voiceBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);
    this.sfxBus.connect(this.reverb);

    // engine
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 380;
    this.engFilter.Q.value = 4.5;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 48;
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'square';
    this.osc2.frequency.value = 72;
    this.osc2.detune.value = 9;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.32;
    this.osc1.connect(this.engFilter);
    this.osc2.connect(o2g).connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.master);
    this.osc1.start();
    this.osc2.start();

    // noise beds
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    const water = ctx.createBufferSource();
    water.buffer = buf;
    water.loop = true;
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 780;
    this.waterFilter.Q.value = 0.75;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    water.connect(this.waterFilter).connect(this.waterGain).connect(this.master);
    water.start();

    const hiss = ctx.createBufferSource();
    hiss.buffer = buf;
    hiss.loop = true;
    this.hissFilter = ctx.createBiquadFilter();
    this.hissFilter.type = 'highpass';
    this.hissFilter.frequency.value = 1600;
    this.boostGain = ctx.createGain();
    this.boostGain.gain.value = 0;
    hiss.connect(this.hissFilter).connect(this.boostGain).connect(this.master);
    hiss.start();

    const rain = ctx.createBufferSource();
    rain.buffer = buf;
    rain.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 900;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(rainFilter).connect(this.rainGain).connect(this.master);
    rain.start();

    this.ready = true;
    this.nextBar = ctx.currentTime + 0.2;
    this.nextBeat = ctx.currentTime + 0.2;
    this.nextBird = ctx.currentTime + 3;
    this.scheduler = setInterval(() => this.schedule(), 200);
    this.loadVoices();
  }

  async loadVoices() {
    if (!this.ctx) return;
    const entries = Object.entries(VOICE);
    await Promise.all(entries.map(async ([key, url]) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const buf = await this.ctx.decodeAudioData(arr.slice(0));
        this.voices[key] = buf;
      } catch (e) { /* voice is optional */ }
    }));
    this.voicesReady = true;
  }

  say(key, gain = 0.9) {
    if (!this.ready || this.muted) return;
    const buf = this.voices[key];
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.voiceBus);
    src.start();
  }

  setWeather(name) {
    this.weather = name;
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(name === 'rain' ? 0.085 : name === 'night' ? 0.012 : 0, t, 0.4);
  }

  thunder() {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.05;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t0);
    lp.frequency.exponentialRampToValueAtTime(60, t0 + 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.2);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + 2.3);
    this.tone(46, 1.8, 'sine', 0.08);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.62, this.ctx.currentTime, 0.06);
  }

  schedule() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const horizon = t + 0.7;

    if (this.nextBar < horizon) {
      this.scheduleBar(this.nextBar);
      this.nextBar += 8.0;
    }
    while (this.nextBeat < horizon) {
      if (this.intensity > 0.18) this.scheduleBeat(this.nextBeat);
      this.nextBeat += 0.5;
    }
    if (this.nextBird < horizon) {
      if (this.intensity < 0.75) this.bird(this.nextBird);
      this.nextBird += 5 + Math.random() * 6;
    }
    this.intensity += (this.targetIntensity - this.intensity) * 0.05;
  }

  scheduleBar(time) {
    const ctx = this.ctx;
    const bar = Math.floor(time / 8) % CHORDS.length;
    const chord = CHORDS[bar];
    const bright = 780 + this.intensity * 1100;
    for (const ratio of chord.notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = chord.root * ratio;
      osc.detune.value = (Math.random() - 0.5) * 9;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(500, time);
      filt.frequency.linearRampToValueAtTime(bright, time + 2.5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.028 + this.intensity * 0.022, time + 1.6);
      g.gain.setValueAtTime(0.028 + this.intensity * 0.022, time + 6.0);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 8.2);
      osc.connect(filt).connect(g).connect(this.musicBus);
      osc.start(time);
      osc.stop(time + 8.4);
    }
    // low brass / sub pulse
    const bass = ctx.createOscillator();
    bass.type = 'triangle';
    bass.frequency.value = chord.root * 0.5;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, time);
    bg.gain.linearRampToValueAtTime(0.05 + this.intensity * 0.04, time + 0.3);
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 3.6);
    bass.connect(bg).connect(this.musicBus);
    bass.start(time);
    bass.stop(time + 3.8);
  }

  scheduleBeat(time) {
    const ctx = this.ctx;
    const beat = Math.round(time / 0.5) % 8;
    if (beat % 4 === 0 || this.intensity > 0.55) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(96, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 * Math.min(1, this.intensity + 0.2), time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
      osc.connect(g).connect(this.musicBus);
      osc.start(time);
      osc.stop(time + 0.26);
    }
    if (beat % 2 === 1 && this.intensity > 0.5) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.035 * this.intensity, time);
      g.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
      src.connect(hp).connect(g).connect(this.musicBus);
      src.start(time);
      src.stop(time + 0.09);
    }
  }

  bird(time) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const base = 1700 + Math.random() * 700;
    osc.frequency.setValueAtTime(base, time);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, time + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(0.018, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    osc.connect(g).connect(this.sfxBus);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  update({ speedNorm = 0, throttle = 0, boost = false, active = true, wet = true, carve = 0 } = {}) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const target = active ? 0.5 + throttle * 0.5 : 0;
    this.engGain.gain.setTargetAtTime(target * 0.075, t, 0.1);
    this.engFilter.frequency.setTargetAtTime(340 + speedNorm * 820 + (boost ? 260 : 0), t, 0.12);
    // The impeller spins up unloaded; the rush of water drops out until touchdown.
    const f = 44 + speedNorm * 96 + (boost ? 26 : 0) + (wet ? 0 : throttle * 24);
    this.osc1.frequency.setTargetAtTime(f, t, 0.12);
    this.osc2.frequency.setTargetAtTime(f * 1.5 + 6, t, 0.12);
    const wash = active && wet ? 0.018 + speedNorm * (0.10 + 0.045 * carve) : 0.012;
    this.waterGain.gain.setTargetAtTime(wash, t, 0.075);
    this.waterFilter.frequency.setTargetAtTime(640 + speedNorm * (260 + carve * 650), t, 0.10);
    this.boostGain.gain.setTargetAtTime(boost ? 0.085 : 0, t, 0.08);
    this.targetIntensity = active ? Math.min(1, 0.28 + speedNorm * 0.6 + (boost ? 0.18 : 0)) : 0.12;
  }

  tone(freq, dur = 0.16, type = 'sine', gain = 0.12, delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  chime() {
    this.tone(880, 0.18, 'sine', 0.11);
    this.tone(1320, 0.26, 'sine', 0.08, 0.07);
  }

  turbo() {
    this.tone(520, 0.14, 'sawtooth', 0.08);
    this.tone(780, 0.18, 'triangle', 0.09, 0.05);
    this.tone(1180, 0.24, 'sine', 0.09, 0.10);
  }

  pickup(air = false) {
    const base = air ? 980 : 740;
    this.tone(base, 0.12, 'sine', 0.1);
    this.tone(base * 1.33, 0.18, 'triangle', 0.09, 0.06);
    if (air) this.tone(base * 1.66, 0.24, 'sine', 0.09, 0.12);
  }

  shield() {
    this.tone(440, 0.16, 'triangle', 0.09);
    this.tone(660, 0.2, 'sine', 0.09, 0.07);
    this.tone(880, 0.28, 'sine', 0.09, 0.14);
  }

  shieldBlock() {
    this.tone(360, 0.12, 'triangle', 0.12);
    this.tone(720, 0.18, 'sine', 0.09, 0.05);
  }

  megaLaunch() {
    this.tone(320, 0.18, 'triangle', 0.11);
    this.tone(520, 0.22, 'sine', 0.1, 0.06);
    this.tone(820, 0.28, 'sine', 0.08, 0.12);
  }

  stuntLand() {
    this.tone(660, 0.14, 'triangle', 0.09);
    this.tone(990, 0.22, 'sine', 0.09, 0.06);
  }

  crash() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1500, t0);
    lp.frequency.exponentialRampToValueAtTime(170, t0 + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.38, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
    src.connect(lp).connect(g).connect(this.sfxBus);
    src.start(t0);
    src.stop(t0 + 0.45);
    this.tone(110, 0.3, 'triangle', 0.22);
  }

  scrape() {
    this.tone(170 + Math.random() * 70, 0.08, 'sawtooth', 0.022);
  }

  // hull-on-hull: a dull wooden knock, lighter than a rock strike so the two
  // impacts read differently
  bump(power = 0.5) {
    if (!this.ready) return;
    this.tone(120 + power * 40, 0.16, 'triangle', 0.10 + power * 0.10);
    this.tone(70, 0.22, 'sine', 0.08 + power * 0.06, 0.01);
  }

  countdown(step) {
    this.tone(step > 0 ? 620 : 980, step > 0 ? 0.14 : 0.4, 'square', 0.08);
    if (step === 3) this.say('count_3');
    if (step === 2) this.say('count_2');
    if (step === 1) this.say('count_1');
    if (step === 0) this.say('go');
  }

  finish(isBest) {
    const notes = [784, 988, 1175, 1568];
    notes.forEach((n, i) => this.tone(n, 0.36, 'triangle', 0.1, i * 0.11));
    this.say(isBest ? 'newbest' : 'finish');
  }

  timeUp() {
    [520, 420, 320].forEach((n, i) => this.tone(n, 0.35, 'sawtooth', 0.07, i * 0.14));
    this.say('timeup');
  }
}
