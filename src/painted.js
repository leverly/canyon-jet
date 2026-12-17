import * as THREE from 'three';

// Material masks are sampled as linear data. The full-frame matte is only
// for the explicit comparison viewer and never projected onto the race.
export class PaintedEnv {
  constructor({ scene, camera, track }) {
    this.scene = scene;
    this.camera = camera;
    this.track = track;
    this.textures = {};
  }

  load() {
    const loader = new THREE.TextureLoader();
    const files = {
      water: './assets/painted/water_day.jpg',
      foam: './assets/painted/foam.png',
      matte: './assets/painted/matte_day.jpg',
    };
    if (this.track.def.style !== 'cel') {
      files.sandstone = './assets/painted/sandstone.png';
      files.whitewater = './assets/painted/whitewater.png';
    }
    return Promise.all(Object.entries(files).map(([k, url]) =>
      new Promise((resolve) => {
        loader.load(url, (tex) => {
          const mask = k === 'sandstone' || k === 'whitewater';
          if (!mask) tex.colorSpace = THREE.SRGBColorSpace;
          if (mask || k === 'water') tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          if (mask) tex.anisotropy = 4;
          this.textures[k] = tex;
          resolve();
        }, undefined, () => resolve());
      })
    ));
  }

  build() {}

  setWeather() {}
}
