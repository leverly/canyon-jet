import * as THREE from 'three';

// Cartoon shading helpers. One shared stepped gradient map drives every
// MeshToonMaterial in the scene so the lighting bands read the same on the
// boat, the rocks and the foliage. The boat's old PBR gelcoat/clearcoat was
// reflecting a PMREM sky with a hot sun disc, which is what smeared that
// blown-out white glare along the hull.
const RAMP_CACHE = new Map();

export function toonRamp(stops) {
  const key = stops.join(',');
  const hit = RAMP_CACHE.get(key);
  if (hit) return hit;
  const data = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    const v = Math.round(THREE.MathUtils.clamp(stops[i], 0, 1) * 255);
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  RAMP_CACHE.set(key, tex);
  return tex;
}

// Four hard steps: shade, shadow side, mid tone, lit. The bottom stops stay
// well above black so a backlit face keeps its colour — the gorge is lit by a
// bright sky bouncing off the water, not by a single sun.
export const RAMP_PAINT = toonRamp([0.58, 0.76, 0.92, 1.0]);
export const RAMP_SOFT = toonRamp([0.62, 0.79, 0.93, 1.0]);
// Three wide steps for cliffs: each slab of rock lands on one flat tone.
export const RAMP_ROCK = toonRamp([0.54, 0.79, 1.0]);

// MeshToonMaterial has no flatShading property, but the shader honours the
// FLAT_SHADED define that WebGLPrograms reads straight off the material, so
// it is assigned after construction (setValues would warn and drop it).
export function toonMaterial(opts = {}) {
  const {
    ramp = RAMP_PAINT, flatShading = false, rim = null,
    // Per-material response to the shared light rig. The canyon is lit hard
    // (sun 2.75 + hemi 1.95 + fill + bounce) so a fully lit rock lands mid-
    // frame. A glossy, high-albedo object under the same rig (the boat hull)
    // sends every toon band over 1.0: ACES then flattens the four steps into
    // one saturated slab, which is what read as the hull "glowing". Scaling
    // the diffuse response on the boat alone keeps the canyon bright while the
    // hull's bands stay apart and its orange stays orange.
    gain = 1,
    ...rest
  } = opts;
  const mat = new THREE.MeshToonMaterial({ ...rest, gradientMap: ramp });
  mat.flatShading = flatShading;
  const r = rim ? { color: rim.color ?? '#fff2d8', strength: rim.strength ?? 0.12 } : null;
  if (r || gain !== 1) {
    mat.onBeforeCompile = (shader) => {
      if (gain !== 1) shader.uniforms.uGain = { value: gain };
      if (r) {
        shader.uniforms.uRimColor = { value: new THREE.Color(r.color) };
        shader.uniforms.uRimStrength = { value: r.strength };
      }
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          ${gain !== 1 ? 'uniform float uGain;' : ''}
          ${r ? 'uniform vec3 uRimColor;\nuniform float uRimStrength;' : ''}`
        )
        .replace(
          'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
          `vec3 toonDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
          ${gain !== 1 ? 'toonDiffuse *= uGain;' : ''}
          vec3 outgoingLight = toonDiffuse + totalEmissiveRadiance;
          ${r ? `// soft painted edge: a warm rim on faces turned away from the camera
          float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          outgoingLight += uRimColor * rimF * uRimStrength;` : ''}`
        );
      if (gain !== 1) mat.userData.gainUniform = shader.uniforms.uGain;
    };
    mat.customProgramCacheKey = () => `toon-g${gain}${r ? '-rim' : ''}`;
  }
  return mat;
}
