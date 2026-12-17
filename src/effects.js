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
          float a = (1.0 - smoothstep(0.1, 0.5, r)) * vAlpha * 0.62;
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
    const drag = Math.exp(-1.81 * dt);
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) {
        this.geo.attributes.aLife.array[i] = 0;
        continue;
      }
      life[i] -= dt / maxLife[i];
      vel[i * 3 + 1] -= 9.2 * dt;
      vel[i * 3] *= drag;
      vel[i * 3 + 2] *= drag;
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
// A short history of actual stern positions keeps the outer crests curved
// after steering. A break in the strip leaves open water under a jump.
export class Wake {
  constructor(scene, maxPoints = 46) {
    this.enabled = new URLSearchParams(location.search).get('wake') !== '0';
    this.max = maxPoints;
    this.pts = [];
    this.geo = new THREE.BufferGeometry();
    const attribute = (name, size) => {
      const attr = new THREE.BufferAttribute(new Float32Array(maxPoints * 2 * size), size);
      this.geo.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
      return attr;
    };
    this.pos = attribute('position', 3);
    this.fade = attribute('aAlpha', 1);
    this.uv = attribute('uv', 2);
    this.indices = new THREE.BufferAttribute(new Uint16Array((maxPoints - 1) * 6), 1);
    this.geo.setIndex(this.indices.setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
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
        varying float vAlpha;
        varying vec2 vUv;
        void main() {
          float x = abs(vUv.x);
          // Long strokes stay attached to the sampled path, not the latest
          // steering angle. Leave two dark cuts between the wash and its lips.
          float t = vUv.y + vUv.x * 1.7;
          float roll = sin(t * 1.55) * sin(t * 0.74 + x * 9.0);
          float comb = sin(t * 2.15 + x * 23.0 + roll * 2.0);
          float crest = abs(x - 0.71 + 0.09 * roll);
          float lip = 1.0 - smoothstep(0.04, 0.28, crest + 0.055 * comb);
          float wash = 1.0 - smoothstep(0.07, 0.46, x + 0.085 * roll);
          float foam = max(lip, wash * 0.76) * (0.77 + 0.15 * roll + 0.08 * comb);
          gl_FragColor = vec4(0.92, 1.0, 0.97, vAlpha * foam);
        }
      `,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.reset();
  }

  reset() {
    this.pts.length = 0;
    this.geo.setDrawRange(0, 0);
    this.detach();
  }

  detach() {
    this.newStrip = true;
    this.timer = 0;
  }

  push(p, right, intensity, dt) {
    if (!this.enabled) return;
    this.timer += dt;
    if (!this.newStrip && this.timer < 0.035) return;
    this.timer = 0;
    const prev = this.pts[0];
    const distance = prev && !this.newStrip ? prev.distance + p.distanceTo(prev.p) : 0;
    this.pts.unshift({ p, right, intensity, distance, life: 1, start: this.newStrip });
    this.newStrip = false;
    if (this.pts.length > this.max) this.pts.pop();
  }

  update(dt) {
    if (!this.pts.length) return;
    let count = 0;
    for (let i = 0; i < this.pts.length; i++) {
      const it = this.pts[i];
      it.life -= dt / 1.55;
      if (it.life <= 0) {
        this.pts.length = i;
        break;
      }
      // Match the widening shoulders at the transom, then let the wash
      // diffuse. Fade in behind the live surface to hide the sample cadence.
      const age = 1 - it.life;
      const width = 1.15 + it.intensity * (1.32 + 5.5 * (1 - Math.exp(-3 * age)));
      const opacity = THREE.MathUtils.smoothstep(age, 0, 0.13) * it.life * it.intensity * 0.50;
      const a = 2 * i;
      for (let j = 0; j < 2; j++) {
        const side = 2 * j - 1;
        this.pos.setXYZ(a + j, it.p.x + side * width * it.right.x, it.p.y + 0.065, it.p.z + side * width * it.right.z);
        this.uv.setXY(a + j, side, it.distance);
        this.fade.setX(a + j, opacity);
      }
      if (i && !this.pts[i - 1].start) {
        this.indices.setXYZ(count, a - 2, a - 1, a);
        this.indices.setXYZ(count + 3, a - 1, a + 1, a);
        count += 6;
      }
    }
    this.geo.setDrawRange(0, count);
    this.pos.needsUpdate = this.uv.needsUpdate = this.fade.needsUpdate = this.indices.needsUpdate = true;
  }
}
