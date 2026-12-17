import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';

const ink = '#122039', white = '#fff9e7', orange = '#ce592d', amber = '#ffba18';
const teal = '#00d3c7', blue = '#136692', ice = '#90faff', steel = '#9ab6c9';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);

// One vertex-coloured batch per rigid part, not one material per paint colour.
export class RacingMesh {
  constructor() {
    this.parts = [];
    this.points = [];
    this.colors = [];
  }

  tri(a, b, c, paint) {
    const color = new THREE.Color(paint);
    for (const v of [a, b, c]) {
      this.points.push(v.x, v.y, v.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }

  quad(a, b, c, d, paint) {
    this.tri(a, b, c, paint);
    this.tri(a, c, d, paint);
  }

  part(g, paint) {
    const rgb = new THREE.Color(paint);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    this.parts.push(g);
  }

  box(x, y, z, w, h, d, paint, pitch = 0) {
    this.part(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), paint);
  }

  oval(x, y, z, rx, ry, rz, paint, segments = 10, rows = 6) {
    this.part(new THREE.SphereGeometry(1, segments, rows).scale(rx, ry, rz).translate(x, y, z), paint);
  }

  tube(a, b, r, paint, endRadius = r, sides = 8) {
    const dir = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(endRadius, r, dir.length(), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    this.part(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), paint);
  }

  jet(x, y, z, r, paint, detailed = false) {
    const ring = (start, end, size, color, taper = size) => this.tube(
      V(x, y, z - start * r), V(x, y, z - end * r), r * size, color, r * taper, detailed ? 16 : 8);
    ring(-0.22, 0.72, 1.12, ink, 0.96);
    ring(0.66, 0.97, 1, paint, 0.95);
    ring(0.96, 1.03, 0.79, '#061120');
    if (detailed) {
      ring(0.19, 0.42, 1.1, steel);
      ring(1.02, 1.05, 0.57, ice);
      ring(1.04, 1.07, 0.45, blue);
      ring(1.06, 1.16, 0.25, ink, 0.13);
    }
  }

  geometry() {
    if (this.points.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
      g.setIndex(Array.from({ length: this.points.length / 3 }, (_, i) => i));
      g.computeVertexNormals();
      this.parts.push(g);
    }
    return mergeGeometries(this.parts, false);
  }
}

// Offsets are in the rotated GLB frame, before BoatPivot's uniform scale.
// The gunwale follows the existing loft, not a second, wider collision hull.
function bodywork(b) {
  // z, half beam, sheer height
  const stations = [[-2.7, 1, .78], [-2.05, 1.08, .79], [-1.25, 1.14, .8], [-.35, 1.16, .81],
    [.55, 1.14, .82], [1.35, 1.05, .83], [2, .88, .84], [2.5, .62, .84], [2.85, .3, .82], [3.05, .05, .8]];
  for (const s of [-1, 1]) {
    let prev;
    for (const [z, w, y] of stations) {
      const p = (inset, dy) => V(s * Math.max(.01, w - inset), y + dy, z);
      const row = [p(.27, .015), p(.225, .082), p(.10, .095), p(-.018, .032),
        p(-.03, -.025), p(-.015, -.095), p(.037, -.232), p(.058, -.271)];
      const colors = [ink, orange, white, orange, ink, white, ink];
      if (prev) colors.forEach((c, i) => b.quad(prev[i], prev[i + 1], row[i + 1], row[i], c));
      prev = row;
    }
  }

  // Raised engine cowling, chamfered shoulders and a split centre stripe.
  const hood = [[-1.58, .85, .87], [-1.92, .95, 1.08], [-2.65, .96, 1.04], [-3.08, .81, .83]];
  // The first five vertices share a straight edge (paint stripes). Fanning
  // across those subdivisions creates zero normals and NaNs in the HDR buffer.
  const cap = row => {
    for (let i = 4; i < row.length - 1; i++) b.tri(row[0], row[i], row[i + 1], ink);
  };
  for (const s of [-1, 1]) {
    let prev;
    for (const [z, w, y] of hood) {
      const p = (x, h) => V(s * x, h, z);
      const row = [p(0, y), p(.034, y), p(.206, y), p(.236, y), p(w - .18, y),
        p(w - .054, y - .07), p(w, y - .18), p(w, .51), p(w - .14, .27), p(0, .23)];
      const colors = [orange, white, ink, orange, white, orange, orange, ink, ink];
      if (prev) colors.forEach((c, i) => b.quad(prev[i], prev[i + 1], row[i + 1], row[i], c));
      else cap(row);
      prev = row;
    }
    cap(prev);
    for (let i = 0; i < 4; i++) {
      const z = -2.08 - i * .139;
      const y = 1.08 + (z + 1.92) * .055;
      b.box(s * .50, y + .01, z, .35, .036, .091, ink, -.055);
      b.box(s * .50, y + .035, z + .025, .344, .025, .05, '#3a5066', -.20);
    }
    b.box(s * .44, .706, -3.092, .51, .115, .058, white);
    b.box(s * .44, .706, -3.127, .45, .072, .027, '#fc3920');
    b.jet(s * .41, .406, -3.07, .225, white, true);
    // Full-width upholstered bucket backs meet the GLB's original piping.
    b.box(s * .31, 1.235, -.844, .47, .41, .115, ink, -.17);
    b.box(s * .31, 1.31, -.905, .32, .146, .045, amber, -.17);
    b.box(s * .31, 1.31, -.933, .202, .043, .021, white, -.17);
  }
  b.box(0, .71, -3.12, .2, .089, .037, ice);
}

function helmet(driver) {
  const h = new RacingMesh();
  const color = driver ? orange : teal;
  const skin = driver ? '#c37549' : '#ffba83';
  h.oval(0, -.063, .092, .222, .202, .205, skin, 16, 10);
  h.oval(0, .02, -.018, .275, .278, .279, color, 24, 16);
  // A continuous white racing stripe wraps over the crown and down the back.
  const stripe = (x, a) => {
    const r = .284 * Math.sqrt(1 - (x / .275) ** 2);
    return V(x, .02 + r * Math.cos(a), -.018 + r * Math.sin(a));
  };
  for (let i = 0; i < 18; i++) {
    const a = -3.72 + i * .286, b = a + .286;
    h.quad(stripe(-.064, a), stripe(.064, a), stripe(.064, b), stripe(-.064, b), white);
  }
  // Recessed goggle band and contrasting buckle are readable from chase view.
  h.oval(0, -.015, -.02, .288, .121, .299, ink, 24, 8);
  h.box(0, -.015, -.317, .136, .089, .031, white);
  h.box(0, -.015, -.337, .079, .046, .017, driver ? amber : blue);
  for (const s of [-1, 1]) {
    const pod = (x) => V(s * x, -.026, -.016);
    h.tube(pod(.244), pod(.301), .1, white, .085, 12);
    h.tube(pod(.3), pod(.309), .058, ink, .058, 12);
    h.tube(pod(.308), pod(.313), .034, color);
    // Distinct lens frames, blue mirrored glass and two painted catchlights.
    h.oval(s * .105, -.02, .23, .144, .12, .096, ink, 14, 8);
    h.oval(s * .105, -.02, .254, .123, .099, .086, white, 14, 8);
    h.oval(s * .105, -.02, .27, .107, .085, .083, '#12406a', 14, 8);
    h.oval(s * .105 - .018, .012, .344, .045, .018, .012, ice);
    h.oval(s * .105 + .044, -.044, .344, .014, .012, .009, white, 6, 4);
    h.tube(V(0, -.182, .265), V(s * .055, -.157, .274), .011, ink);
    if (!driver) {
      // Twin cat-ear fairings versus the driver's single swept dorsal fin.
      const tip = V(s * .224, .406, -.078);
      const a = V(s * .065, .242, -.116), b = V(s * .247, .122, -.108), c = V(s * .17, .164, .088);
      h.tri(a, tip, b, ink); h.tri(b, tip, c, teal); h.tri(c, tip, a, white);
      h.tri(V(s * .12, .24, -.124), V(s * .221, .355, -.096), V(s * .219, .177, -.12), '#ff6380');
    } else {
      const a = V(s * .04, .283, .058), b = V(s * .04, .155, -.238);
      const tip = V(s * .021, .407, -.239);
      h.tri(a, b, tip, amber);
      h.tri(b, V(s * .018, .298, -.304), tip, ink);
    }
  }
  if (driver) {
    h.quad(V(-.04, .283, .058), V(.04, .283, .058), V(.021, .407, -.239), V(-.021, .407, -.239), white);
    h.quad(V(-.021, .407, -.239), V(.021, .407, -.239), V(.018, .298, -.304), V(-.018, .298, -.304), amber);
    h.quad(V(-.018, .298, -.304), V(.018, .298, -.304), V(.04, .155, -.238), V(-.04, .155, -.238), ink);
  }
  return h;
}

function vest(driver, fixed) {
  const b = new RacingMesh();
  const color = driver ? amber : '#ed9f39';
  const seat = driver ? .335 : -.335;
  b.oval(0, .222, 0, .214, .28, .157, ink);
  b.oval(0, .31, 0, .246, .23, .19, color, 14, 8);
  b.oval(0, .219, 0, .242, .06, .185, ink);
  b.box(0, .22, .191, .079, .059, .021, steel);
  for (const s of [-1, 1]) {
    b.tube(V(s * .137, .392, -.141), V(s * .137, .388, .142), .068, color);
    b.box(s * .135, .388, .185, .078, .057, .027, white);
    b.box(s * .135, .388, -.185, .078, .057, .027, white);
    // Hands stay planted on the wheel or grab bar as the torso leans.
    const elbow = V(seat + s * .232, 1.164, -.244);
    const hand = V(driver ? .28 + s * .18 : -.374 + s * .144, driver ? 1.225 : 1.158, driver ? .066 : .004);
    fixed.tube(V(seat + s * .18, 1.37, -.483), elbow, .092, ink, .078);
    fixed.tube(elbow, hand, .08, ink, .056);
    fixed.tube(elbow.clone().lerp(hand, .61), elbow.clone().lerp(hand, .82), .071, color);
    fixed.oval(hand.x, hand.y, hand.z, .067, .073, .072, ink);
    fixed.oval(seat + s * .118, 1.068, -.347, .109, .111, .266, ink);
  }
  return b;
}

export function installRaceKit(pivot) {
  const material = toonMaterial({ vertexColors: true, side: THREE.DoubleSide, ramp: RAMP_PAINT, gain: .54 });
  const attach = (parent, batch, name) => {
    const mesh = new THREE.Mesh(batch.geometry(), material);
    mesh.name = name;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const fixed = new RacingMesh();
  bodywork(fixed);
  fixed.tube(V(-.57, 1.158, .005), V(-.18, 1.158, .005), .024, steel);
  const crew = [true, false].map(driver => {
    const name = driver ? 'Marlin' : 'Lynx';
    const body = attach(pivot, vest(driver, fixed), name + ' • Vest');
    body.position.set(driver ? .335 : -.335, 1.008, -.533);
    const head = attach(body, helmet(driver), name + ' • Helmet');
    head.position.set(0, driver ? .741 : .702, .045);
    return { body, head };
  });
  attach(pivot, fixed, 'Race trim and twin waterjets');

  let compression = 0, velocity = 0;
  return {
    setFirstPerson(on) { crew[0].body.visible = !on; },
    reset() { compression = velocity = 0; },
    land(power) { velocity = Math.min(3.1, power * 2.8); },
    update(dt, boat) {
      // Damped landing compression, evaluated once per existing physics step.
      velocity -= (compression * 340 + velocity * 20) * dt;
      compression += velocity * dt;
      const speed = Math.min(1, boat.normSpeed);
      const lean = boat.steerSmooth * (.45 + speed * .55);
      const lift = boat.airborne ? Math.min(1, boat.airTime * 6) : 0;
      for (let i = 0; i < crew.length; i++) {
        const { body, head } = crew[i];
        const bob = Math.sin(boat.time * 3.2 + i * 2) * .008;
        body.position.y = 1.008 + bob + lift * (.042 + i * .025) - compression * (1 + i * .18);
        body.rotation.z = -lean * (.16 + i * .036);
        body.rotation.x = .04 + speed * .063 + compression * 1.45 - lift * .11;
        head.rotation.set(.035 + compression * 1.3 - lift * .08, lean * .33 + bob * 4, lean * .065);
      }
    },
  };
}
