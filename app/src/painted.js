import * as THREE from 'three';

// Painted matte layers cut from the supplied reference still.
// The 3D scene stays fully playable; these layers add the hand-painted
// rock/sky/foliage language behind and around it.
export class PaintedEnv {
  constructor({ scene, camera, track }) {
    this.scene = scene;
    this.camera = camera;
    this.track = track;
    this.textures = {};
    this.cliffMats = [];
    this.fgMats = [];
    // the painted corner banks were cut for the old billiard-flat water and
    // read as a grey wash over the circuit; keep them opt-in via ?fg=1
    this.showForeground = new URLSearchParams(location.search).get('fg') === '1';
  }

  load() {
    const loader = new THREE.TextureLoader();
    const files = {
      sky: './assets/painted/sky_day.jpg',
      cliffL: './assets/painted/cliff_left.png',
      cliffR: './assets/painted/cliff_right.png',
      water: './assets/painted/water_day.jpg',
      foam: './assets/painted/foam.png',
      fgL: './assets/painted/foreground_left.png',
      fgR: './assets/painted/foreground_right.png',
      matte: './assets/painted/matte_day.jpg',
    };
    return Promise.all(Object.entries(files).map(([k, url]) =>
      new Promise((resolve) => {
        loader.load(url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          if (k === 'sky' || k === 'water') {
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          }
          if (k === 'sky') tex.repeat.set(2, 1);
          this.textures[k] = tex;
          resolve();
        }, undefined, () => resolve());
      })
    ));
  }

  build() {
    const { scene, camera, track } = this;
    const t = this.textures;

    // painted sky dome (day only; night/rain use the procedural sky)
    if (t.sky) {
      const geo = new THREE.CylinderGeometry(780, 780, 720, 96, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        map: t.sky, side: THREE.BackSide, fog: false, depthWrite: false,
      });
      this.skyCyl = new THREE.Mesh(geo, mat);
      this.skyCyl.position.y = 170;
      this.skyCyl.renderOrder = -2;
      scene.add(this.skyCyl);
    }

    // camera-anchored painted foreground banks (reference bottom corners)
    scene.add(camera);
    const fgGroup = new THREE.Group();
    camera.add(fgGroup);
    const addFg = (tex, x) => {
      // The camera-anchored painted banks read as a grey wash over the new
      // water; keep them out of the way by default.
      if (!tex || !this.showForeground) return;
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0.14,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.66), mat);
      mesh.position.set(x * 0.94, -0.98, -2.05);
      mesh.renderOrder = 30;
      fgGroup.add(mesh);
      this.fgMats.push(mat);
    };
    addFg(t.fgL, -1.72);
    addFg(t.fgR, 1.72);
    this.fgGroup = fgGroup;
  }

  setWeather(name) {
    if (this.skyCyl) this.skyCyl.visible = name === 'day';
    const cliff = name === 'night' ? '#2f3b55' : name === 'rain' ? '#8e9a9e' : '#ffffff';
    for (const m of this.cliffMats) m.color.set(cliff);
    for (const m of this.fgMats) {
      m.color.set(cliff);
      m.opacity = name === 'day' ? 0.14 : 0.09;
    }
  }
}
