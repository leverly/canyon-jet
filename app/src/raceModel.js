import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial, RAMP_PAINT } from './toon.js';

const ink = '#122039', white = '#dfd5b9', orange = '#ce592d', amber = '#ffba18';
const teal = '#00c2b8', blue = '#136692', ice = '#90faff', steel = '#718597';
const navy = '#1d3654', cream = '#cbbd98', tangerine = '#d75d23';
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
      ring(1.02, 1.06, 0.53, '#285062');
      ring(1.05, 1.16, 0.29, navy, 0.15);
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
  // z, half beam, sheer, optional engine lid height. The last two aft
  // sections carry the rub rail around the corners of the transom.
  const stations = [
    [-3.02, .83, .795, .937], [-2.91, .94, .79, .966], [-2.7, 1, .78, 1.012],
    [-2.05, 1.08, .79, 1.012], [-1.76, 1.105, .794, 1.012], [-1.25, 1.14, .8, .861],
    [-.35, 1.16, .81], [.55, 1.14, .82], [1.35, 1.05, .83], [2, .88, .84],
    [2.5, .62, .84], [2.85, .3, .82], [3.068, .05, .8],
  ];
  const belt = [tangerine, '#e17432', orange, cream, navy, ink];
  const chine = v => V(v.x * .72, .237, v.z);
  for (const s of [-1, 1]) {
    let prev, hood;
    for (const [z, w, y, lid] of stations) {
      const p = (x, h) => V(s * x, h, z);
      const k = Math.min(1, w / .34);
      const row = [p(w - .255 * k, y + .084), p(w - .075 * k, y + .094),
        p(w + .012, y + .046), p(w + .021, y - .065), p(w + .028, y - .109),
        p(w + .018, y - .205), p(w - (z < -2.7 ? .074 : .194 * k), y - .276)];
      if (lid) {
        const top = [p(0, lid), p(w - .412, lid), row[0]];
        if (!hood) {
          // Crosswise paint breaks share actual vertices with the side rail.
          const brow = [...top, row[1], row[2], row[3]];
          const mid = p(0, row[3].y);
          for (let i = 0; i < 5; i++) b.tri(mid, brow[i], brow[i + 1], i < 3 ? tangerine : orange);
          for (let i = 3; i < 6; i++) {
            b.quad(p(0, row[i].y), row[i], row[i + 1], p(0, row[i + 1].y), belt[i]);
          }
          b.quad(p(0, row[6].y), row[6], chine(row[6]), p(0, .237), '#101c2b');
        } else {
          b.quad(hood[0], hood[1], top[1], top[0], tangerine);
          b.quad(hood[1], hood[2], top[2], top[1], '#b6461d');
        }
        hood = top;
      } else {
        const foot = v => V(v.x, v.y - .102, v.z);
        b.quad(prev[0], row[0], foot(row[0]), foot(prev[0]), navy);
        if (hood) {
          for (let i = 0; i < 2; i++) b.quad(hood[i], hood[i + 1], foot(hood[i + 1]), foot(hood[i]), ink);
          hood = null;
        }
      }
      if (prev) {
        belt.forEach((c, i) => b.quad(prev[i], prev[i + 1], row[i + 1], row[i], c));
        // Only the short overhang needs an underside; the GLB starts at -2.7.
        if (z <= -2.7) {
          const a = prev[6], d = row[6];
          b.quad(a, chine(a), chine(d), d, ink);
          b.quad(chine(a), V(0, .237, a.z), V(0, .237, d.z), chine(d), ink);
        }
      }
      prev = row;
    }
    const nose = V(0, .76, prev[0].z + .038);
    belt.forEach((c, i) => b.tri(nose, prev[i], prev[i + 1], c));
    // Dark inset louvres sit on the level portion of the lid. No white
    // longitudinal stripes cutting across the orange rear shoulder.
    b.box(s * .295, 1.014, -2.236, .464, .035, .7, ink);
    for (let i = 0; i < 3; i++) {
      b.box(s * .295, 1.047, -2.443 + i * .205, .396, .054, .112, navy, -.16);
    }
    b.jet(s * .388, .436, -3.012, .198, '#526578', true);
    // Low wraparound bolsters leave the moving life jackets exposed.
    b.box(s * .335, 1.027, -.835, .51, .174, .145, navy, -.16);
    for (const side of [-1, 1]) {
      b.oval(s * .335 + side * .226, 1.032, -.656, .068, .122, .212, ink);
    }
  }
}

function helmet(driver) {
  const h = new RacingMesh();
  const color = driver ? orange : teal;
  const skin = driver ? '#c37549' : '#ffba83';
  h.oval(0, -.063, .092, .222, .202, .205, skin, 16, 10);
  h.oval(0, .02, -.018, .275, .278, .279, color, 24, 16);
  // Follow the crown in both directions so the stripe's centre cannot
  // disappear into the shell between two vertices at grazing angles.
  const stripe = (x, a) => {
    const r = .288 * Math.sqrt(1 - (x / .275) ** 2);
    return V(x, .02 + r * Math.cos(a), -.018 + r * Math.sin(a));
  };
  for (let i = 0; i < 20; i++) {
    const a = -3.72 + i * .255, b = a + .255;
    for (const x of [-.052, .052]) {
      h.quad(stripe(0, a), stripe(x, a), stripe(x, b), stripe(0, b), white);
    }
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
  const color = driver ? '#ffbf16' : '#ffb21a';
  const seat = driver ? .335 : -.335;
  b.oval(0, .114, 0, .201, .177, .147, ink);
  // Each cross section runs from the centre back around to the chest.
  // The webbing is part of the jacket surface, not a decal on top of it.
  const pads = [
    [.066, .195, .158, ink], [.105, .217, .181, '#e08611'],
    [.194, .238, .207, color], [.255, .245, .211, ink],
    [.425, .266, .213, color], [.486, .229, .19, '#ffce35'], [.512, .161, .13, color],
  ];
  b.box(0, .224, .21, .084, .067, .025, steel);
  for (const s of [-1, 1]) {
    let prev;
    for (const [y, w, d, paint] of pads) {
      const p = (x, z) => V(s * x * w, y, z * d);
      const row = [p(0, -1), p(.43, -1), p(.61, -1), p(.8, -.91), p(1, -.54),
        p(1, .49), p(.74, .9), p(.18, 1), p(0, 1)];
      for (let i = 0; i < row.length - 1; i++) {
        if (prev) {
          const strap = i === 1 && y <= .486;
          b.quad(prev[i], prev[i + 1], row[i + 1], row[i], strap || i === 7 ? ink : paint);
        }
        if (!prev || y === pads.at(-1)[0]) b.tri(p(0, 0), row[i], row[i + 1], paint);
      }
      prev = row;
    }
    b.box(s * .133, .356, -.216, .064, .047, .021, cream);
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
