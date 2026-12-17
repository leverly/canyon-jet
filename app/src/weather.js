import * as THREE from 'three';

export const WEATHER_NAMES = ['day', 'night', 'rain'];

// The painted water crop tiles with visible seams on the closed circuits, so it
// is off unless explicitly requested for reference-comparison renders.
export const PAINT_WATER = new URLSearchParams(location.search).get('paint') === '1';

export const PRESETS = {
  day: {
    sky: {
      zenith: '#144ca0', horizon: '#689ff2', cloud: '#fff0d8',
      sunColor: '#ffe9c6', sunDir: [0.55, 0.72, -0.42], cloudiness: 0.92,
      night: 0, sunPower: 2.4, glow: 0.14, stars: 0,
    },
    light: {
      sunColor: '#ffe9c6', sunIntensity: 2.75,
      hemiSky: '#d8f0fb', hemiGround: '#a97a58', hemi: 1.95, fill: 0.72, bounce: 0.46,
      fog: '#96b7d8', near: 16, far: 165, exposure: 1.16,
    },
    water: { shallow: '#79c7ad', mid: '#388b87', deep: '#24597d', foam: '#f6f7f2', reflect: '#e3f3f2', rain: 0 },
    post: { bloom: 0.045, vignette: 0.34, grain: 0.003 },
    grip: 1.0,
  },
  night: {
    sky: {
      zenith: '#040813', horizon: '#132840', cloud: '#2b3546',
      sunColor: '#cfe0ff', sunDir: [-0.35, 0.5, -0.78], cloudiness: 0.35,
      night: 1, sunPower: 3.0, glow: 0.10, stars: 1,
    },
    light: {
      sunColor: '#a9c6ff', sunIntensity: 0.42,
      hemiSky: '#1b3350', hemiGround: '#0a1118', hemi: 0.32, fill: 0.08, bounce: 0.06,
      fog: '#0a1622', near: 80, far: 420, exposure: 1.32,
    },
    water: { shallow: '#1d4650', mid: '#123640', deep: '#081c28', foam: '#c8d8d8', reflect: '#6f8bb0', rain: 0 },
    post: { bloom: 0.2, vignette: 0.8, grain: 0.02 },
    grip: 1.0,
  },
  rain: {
    sky: {
      zenith: '#4d5a63', horizon: '#8b9aa2', cloud: '#c3ccd0',
      sunColor: '#dfe8ee', sunDir: [0.3, 0.6, -0.5], cloudiness: 1.55,
      night: 0, sunPower: 0.7, glow: 0.08, stars: 0,
    },
    light: {
      sunColor: '#cdd6dc', sunIntensity: 0.55,
      hemiSky: '#8fa3ad', hemiGround: '#394740', hemi: 1.05, fill: 0.2, bounce: 0.18,
      fog: '#8b9aa1', near: 65, far: 360, exposure: 0.98,
    },
    water: { shallow: '#4f7f7f', mid: '#31605f', deep: '#1a3a40', foam: '#e8eef0', reflect: '#9aa8ad', rain: 1 },
    post: { bloom: 0.18, vignette: 0.7, grain: 0.024 },
    grip: 0.8,
  },
};

export function weatherFromUrl() {
  const w = new URLSearchParams(location.search).get('w');
  return WEATHER_NAMES.includes(w) ? w : 'day';
}

class Rain {
  constructor(scene, count = 1500) {
    this.count = count;
    this.offsets = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    this.positions = new Float32Array(count * 6);
    const rng = () => Math.random();
    for (let i = 0; i < count; i++) {
      this.offsets[i * 3] = (rng() - 0.5) * 64;
      this.offsets[i * 3 + 1] = rng() * 30;
      this.offsets[i * 3 + 2] = (rng() - 0.5) * 64;
      this.speeds[i] = 16 + rng() * 12;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#d7e4ec'), transparent: true, opacity: 0.38, depthWrite: false,
    });
    this.mesh = new THREE.LineSegments(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.active = false;
  }

  setActive(on) {
    this.active = on;
    this.mesh.visible = on;
  }

  update(dt, camera) {
    if (!this.active) return;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < this.count; i++) {
      let x = this.offsets[i * 3];
      let y = this.offsets[i * 3 + 1];
      let z = this.offsets[i * 3 + 2];
      y -= this.speeds[i] * dt;
      if (y < -2) {
        y += 30;
        x = (Math.random() - 0.5) * 64;
        z = (Math.random() - 0.5) * 64;
      }
      this.offsets[i * 3] = x;
      this.offsets[i * 3 + 1] = y;
      this.offsets[i * 3 + 2] = z;
      const wx = cx + x, wy = cy - 4 + y, wz = cz + z;
      const len = 0.8 + this.speeds[i] * 0.035;
      this.positions[i * 6] = wx;
      this.positions[i * 6 + 1] = wy;
      this.positions[i * 6 + 2] = wz;
      this.positions[i * 6 + 3] = wx + 0.08;
      this.positions[i * 6 + 4] = wy - len;
      this.positions[i * 6 + 5] = wz;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

export class WeatherFX {
  constructor({ scene, camera, renderer, sky, water, lighting, gates, boat, audio, bloom, gradePass, clouds, painted }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.sky = sky;
    this.water = water;
    this.lighting = lighting;
    this.gates = gates;
    this.boat = boat;
    this.audio = audio;
    this.bloom = bloom;
    this.gradePass = gradePass;
    this.clouds = clouds;
    this.painted = painted;
    this.name = 'day';
    this.gripMul = 1;
    this.rain = new Rain(scene);
    this.flash = 0;
    this.nextLightning = 6 + Math.random() * 8;
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.hemi = lighting.hemi;
    this.sun = lighting.sun;
    this.fill = lighting.fill;
    this.bounce = lighting.bounce;
  }

  apply(name) {
    const p = PRESETS[name] || PRESETS.day;
    this.name = name;
    this.gripMul = p.grip;

    const su = this.sky.material.uniforms;
    if (su) {
      su.uZenith.value.set(p.sky.zenith);
      su.uHorizon.value.set(p.sky.horizon);
      su.uCloud.value.set(p.sky.cloud);
      su.uSunColor.value.set(p.sky.sunColor);
      su.uSunDir.value.set(...p.sky.sunDir).normalize();
      if (su.uCloudiness) su.uCloudiness.value = p.sky.cloudiness;
      if (su.uNight) su.uNight.value = p.sky.night;
      if (su.uSunPower) su.uSunPower.value = p.sky.sunPower;
      if (su.uGlow) su.uGlow.value = p.sky.glow;
      if (su.uStars) su.uStars.value = p.sky.stars;
    }

    // Keep the sky, specular lobe and travelling shadow rig in the same
    // world-space frame, including the cel palette's subsequent sky override.
    this.sun.userData.sunDir = su?.uSunDir.value ?? new THREE.Vector3(...p.sky.sunDir).normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sun.userData.sunDir, 170);
    this.sun.color.set(p.light.sunColor);
    this.sun.intensity = p.light.sunIntensity;
    this.hemi.color.set(p.light.hemiSky);
    this.hemi.groundColor.set(p.light.hemiGround);
    this.hemi.intensity = p.light.hemi;
    this.fill.intensity = p.light.fill;
    // Oppose the key across the gorge, keeping backlit sandstone readable.
    const dir = this.sun.userData.sunDir;
    this.fill.position.set(-dir.x, 0.44, -dir.z);
    if (this.bounce && p.light.bounce != null) this.bounce.intensity = p.light.bounce;
    this.scene.fog.color.set(p.light.fog);
    this.scene.fog.near = p.light.near;
    this.scene.fog.far = p.light.far;
    this.scene.background.set(p.sky.horizon);
    this.renderer.toneMappingExposure = p.light.exposure;

    const wu = this.water.mesh.material.uniforms;
    wu.uShallow.value.set(p.water.shallow);
    wu.uMid.value.set(p.water.mid);
    wu.uDeep.value.set(p.water.deep);
    wu.uFoam.value.set(p.water.foam);
    wu.uSunDir.value = this.sun.userData.sunDir;
    wu.uSunLight.value.copy(this.sun.color).multiplyScalar(p.light.sunIntensity / PRESETS.day.light.sunIntensity);
    if (wu.uReflectTint) wu.uReflectTint.value.set(p.water.reflect);
    if (wu.uRain) wu.uRain.value = p.water.rain;
    wu.uFogColor.value.set(p.light.fog);
    wu.uFogNear.value = p.light.near;
    wu.uFogFar.value = p.light.far;

    if (this.bloom) this.bloom.strength = p.post.bloom;
    if (this.gradePass) {
      this.gradePass.uniforms.uVignette.value = p.post.vignette;
      this.gradePass.uniforms.uGrain.value = p.post.grain;
    }

    const lampMat = this.gates[0] && this.gates[0].lampMat;
    const buoyMat = this.gates[0] && this.gates[0].buoyMat;
    const lampLevel = name === 'night' ? 4.0 : name === 'rain' ? 1.4 : 0.15;
    if (lampMat) lampMat.emissiveIntensity = lampLevel;
    if (buoyMat) buoyMat.emissiveIntensity = name === 'night' ? 1.1 : 0.05;

    if (this.clouds) {
      const c = name === 'night' ? '#25303f' : name === 'rain' ? '#b7c1c5' : '#f7eedc';
      const o = name === 'night' ? 0.10 : name === 'rain' ? 0.35 : 0.22;
      this.clouds.children.forEach((sp) => {
        sp.material.color.set(c);
        sp.material.opacity = o;
      });
    }

    if (this.painted) this.painted.setWeather(name);
    // a light cloud veil over the day sky: the reference still has broken
    // cumulus and a clear sky reads as a gradient backdrop
    if (this.clouds) this.clouds.visible = true;
    if (wu.uPaintMix) {
      // the reference water still is a single photo crop; tiling it in world
      // space draws visible straight-edged patches over the circuit water.
      // keep it opt-in for the reference-comparison shots.
      wu.uPaintMix.value = PAINT_WATER
        ? (name === 'day' ? 0.14 : name === 'rain' ? 0.09 : 0.05)
        : 0;
      wu.uPaintTint.value.set(name === 'night' ? '#5a6f8f' : name === 'rain' ? '#aab4b6' : '#c8d8d4');
    }

    this.boat.setNight(name === 'night');
    this.rain.setActive(name === 'rain');
    if (this.audio) this.audio.setWeather(name);
    this.flash = 0;
    this.nextLightning = 4 + Math.random() * 7;
  }

  update(dt) {
    this.rain.update(dt, this.camera);
    if (this.name === 'rain') {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.nextLightning = 7 + Math.random() * 10;
        if (!this.reduceMotion) this.flash = 1;
        if (this.audio) this.audio.thunder();
      }
    }
    if (this.flash > 0) {
      // A distant storm lifts the ambient scene gently; never flash the screen.
      this.flash = Math.max(0, this.flash - dt * 1.25);
      const pulse = Math.sin(Math.PI * this.flash) ** 2;
      this.sun.intensity = PRESETS.rain.light.sunIntensity + pulse * 0.16;
      this.water.mesh.material.uniforms.uSunLight.value.copy(this.sun.color)
        .multiplyScalar(this.sun.intensity / PRESETS.day.light.sunIntensity);
    }
  }
}
