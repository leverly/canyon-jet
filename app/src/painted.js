import * as THREE from 'three';

// Painted layers cut from the supplied reference still. Only the water crop and
// the foam tile are still sampled (by the water shader, and only when ?paint=1);
// the matte stays for the ?matte= reference view. The old painted sky cylinder,
// cliff banks and camera-anchored foreground plates were removed: the sky
// cylinder sat inside the 820 m procedural sky sphere (fully occluded, one
// wasted draw + a 4 MB texture), and the cliff plates were never built at all.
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
    return Promise.all(Object.entries(files).map(([k, url]) =>
      new Promise((resolve) => {
        loader.load(url, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          if (k === 'water') tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          this.textures[k] = tex;
          resolve();
        }, undefined, () => resolve());
      })
    ));
  }

  build() {}

  setWeather() {}
}
