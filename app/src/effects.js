import * as THREE from 'three';

// ---------------------------------------------------------------- spray
export class Spray {
  constructor(scene, count = 420) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size = new Float32Array(count);
    this.floor = new Float32Array(count);
    this.cursor = 0;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#f7fbf8') } },
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mv.z);
          vAlpha = clamp(aLife, 0.0, 1.0) * smoothstep(1.5, 6.0, dist);
          // cartoon droplets: small and crisp. The old 26 px cap made a few
          // near-camera puffs read as soft white balls the size of the hull.
          gl_PointSize = min(13.0, aSize * (92.0 / dist));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d);
          float a = smoothstep(0.5, 0.1, r) * vAlpha * 0.62;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
    this._lifeAttr = this.geo.attributes.aLife;
    this._sizeAttr = this.geo.attributes.aSize;
  }

  emit(p, v, life, size) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x;
    this.vel[i * 3 + 1] = v.y;
    this.vel[i * 3 + 2] = v.z;
    this.life[i] = 1;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.floor[i] = p.y;
  }

  burst(p, amount = 30, power = 5) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 1.5 + Math.random() * power;
      this.emit(
        p,
        {
          x: Math.cos(a) * power * 0.5,
          y: up,
          z: Math.sin(a) * power * 0.5,
        },
        0.5 + Math.random() * 0.7,
        0.7 + Math.random() * 1.2
      );
    }
  }

  update(dt) {
    const { pos, vel, life, maxLife, floor } = this;
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) {
        this.geo.attributes.aLife.array[i] = 0;
        continue;
      }
      life[i] -= dt / maxLife[i];
      vel[i * 3 + 1] -= 9.2 * dt;
      vel[i * 3] *= 0.985;
      vel[i * 3 + 2] *= 0.985;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < floor[i]) {
        pos[i * 3 + 1] = floor[i];
        vel[i * 3 + 1] = 0;
        life[i] -= dt * 2.2;
      }
      this.geo.attributes.aLife.array[i] = Math.max(0, life[i]);
    }
    this.geo.attributes.position.needsUpdate = true;
    this._lifeAttr.needsUpdate = true;
    this._sizeAttr.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- wake ribbon
// The ribbon reads as a wide flat sheet at this camera angle; the water shader's
// stern foam plus the spray particles already carry the wake, so the ribbon is
// opt-in for close-up shots (?wake=1).
export class Wake {
  constructor(scene, maxPoints = 46) {
    this.enabled = new URLSearchParams(location.search).get('wake') === '1';
    this.max = maxPoints;
    this.pts = [];
    this.geo = new THREE.BufferGeometry();
    this.posArr = new Float32Array(maxPoints * 2 * 3);
    this.alphaArr = new Float32Array(maxPoints * 2);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphaArr, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < maxPoints - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#f6fbf8') } },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          vAlpha = aAlpha;
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          float edge = smoothstep(0.0, 0.6, vUv.x) * smoothstep(1.0, 0.4, vUv.x);
          float a = vAlpha * edge * 0.62;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    // uv for the strip
    const uv = new Float32Array(maxPoints * 2 * 2);
    for (let i = 0; i < maxPoints; i++) {
      const v = i / (maxPoints - 1);
      uv[i * 4] = 0; uv[i * 4 + 1] = v;
      uv[i * 4 + 2] = 1; uv[i * 4 + 3] = v;
    }
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.timer = 0;
  }

  reset() {
    this.pts.length = 0;
    this.geo.setDrawRange(0, 0);
  }

  push(pos, right, intensity, dt) {
    if (!this.enabled) return;
    this.timer += dt;
    if (this.timer < 0.055 && this.pts.length > 0) return;
    this.timer = 0;
    const width = 0.62 + Math.min(14, this.pts.length) * 0.022;
    const p = pos.clone();
    this.pts.unshift({ p, right: right.clone(), width, life: 1 });
    if (this.pts.length > this.max) this.pts.pop();
    this.rebuild(intensity);
  }

  rebuild(intensity) {
    const n = this.pts.length;
    if (n < 2) {
      this.geo.setDrawRange(0, 0);
      return;
    }
    for (let i = 0; i < n; i++) {
      const it = this.pts[i];
      const age = i / (n - 1);
      const alpha = Math.pow(1 - age, 2.2) * 0.24 * intensity;
      const r = it.right.clone().multiplyScalar(it.width * (1 + age * 1.0));
      this.posArr[i * 6] = it.p.x - r.x;
      this.posArr[i * 6 + 1] = it.p.y + 0.035;
      this.posArr[i * 6 + 2] = it.p.z - r.z;
      this.posArr[i * 6 + 3] = it.p.x + r.x;
      this.posArr[i * 6 + 4] = it.p.y + 0.035;
      this.posArr[i * 6 + 5] = it.p.z + r.z;
      this.alphaArr[i * 2] = alpha;
      this.alphaArr[i * 2 + 1] = alpha;
    }
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  update(dt) {
    if (!this.enabled) return;
    // age points so the ribbon fades even when stationary
    for (const it of this.pts) it.life -= dt * 0.5;
    this.rebuild(this.lastIntensity ?? 0.6);
  }

  setIntensity(v) {
    this.lastIntensity = v;
  }
}
