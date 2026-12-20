import * as THREE from "three";

// Negative knot numbers form the vertical segment behind the opening reticle.
// Below the reticle it drifts off to one side and fades out past the screen.
// The crest at knot zero bends that same strand away into the landscape.
const leadIn = [
  [-0.85, -12.5, -0.7],
  [-0.2, -5.3, -1.68],
  [0, 0, -2.45],
  [0, 3.25, -3.6],
];
const knots = [
  ...leadIn,
  [0.32, 5.35, -7.1],
  [2.6, 5.8, -10.4],
  [1.1, 3.5, -13.7],
  [-2.5, -0.52, -17],
  [1.45, 2.3, -23],
  [-2, 2.12, -26],
  [-4.8, 0.58, -30],
  [-4.65, -1.25, -35],
  [0.15, -1, -41],
  [4.2, 1.25, -46],
  [3, 0.24, -51],
  [0.72, -0.75, -57],
  [-3.4, 0.75, -63],
  [-1, 2.5, -69],
  [4, 1.45, -73],
  [5, -0.4, -77],
  [2, -2, -79],
  [-3, -1.75, -77],
  [-4, 0.3, -80],
  [0, 2.55, -83],
  [4.85, 1, -81],
  [3, -1.65, -77],
  [-3.7, -1.9, -78],
  [-4.7, 1.05, -85],
  [1.1, 2, -92],
  [4.5, -0.85, -99],
  [-0.9, -1.2, -106],
  [-5, 1.1, -114],
  [-1, 3, -121],
  [4.6, 1, -128],
  [2, -1.65, -135],
  [-3.7, -0.65, -142],
  [-6, 1, -148],
  [0, -1.4, -153],
  [7, 0, -158],
  [0, 1, -184],
];
export const strand = new THREE.CatmullRomCurve3(knots.map((k) => new THREE.Vector3(...k)));
const divisions = 64;
strand.arcLengthDivisions = (knots.length - 1) * divisions;
const lengths = strand.getLengths();
export const length = strand.getLength();
export const distanceAt = (knot: number) => lengths[divisions * (knot + leadIn.length)];

const { smoothstep: sm, clamp, lerp } = THREE.MathUtils;

// Scroll position, knot reached by the moving ember. Interpolate distance with
// monotone Hermite tangents so scroll speed stays continuous through the bends.
const beats = [
  [1.12, -2],
  [1.58, -1],
  [1.73, 0],
  [1.94, 1],
  [2.32, 2],
  [3, 3],
  [4, 4],
  [4.62, 5],
  [5.4, 8],
  [6.35, 10],
  [7, 11],
  [8, 14],
  [10.7, 17],
  [13.4, 19],
  [15, 21],
  [17.45, 22],
  [18.15, 23],
  [19.5, 27],
  [20.6, 30],
  [21.4, 32],
  [22, 34],
].map(([at, k]) => ({ at, meters: distanceAt(k) }));
const slopes = beats.slice(1).map(({ at, meters }, i) => (meters - beats[i].meters) / (at - beats[i].at));
const tangents = beats.map((_, i) =>
  i === 0 || i === slopes.length ? 0 : 2 / (1 / slopes[i - 1] + 1 / slopes[i]),
);

export function emberDistance(p: number) {
  if (p <= beats[0].at) return beats[0].meters;
  const i = beats.findLastIndex((b) => b.at <= p);
  const a = beats[i],
    b = beats[i + 1];
  if (!b) return a.meters;
  const dt = b.at - a.at,
    t = (p - a.at) / dt;
  return lerp(a.meters, b.meters, sm(t, 0, 1)) + dt * t * (1 - t) * ((1 - t) * tangents[i] - t * tangents[i + 1]);
}

// The camera coasts at the photographs, then accelerates through the gaps.
// Time, camera x/y/z, target x/y and bank (radians).
const shots = [
  [0, 0, 0, 10, 0, 0, 0],
  // Drift off-axis as the zoom begins: the strand separates from the reticle
  // in parallax and the near blocks loom on one side.
  [1, -1.05, 0.22, 7.3, 0.3, 0.05, -0.06],
  [1.43, 0, 0.1, 3.4, 0, -0.65, -0.09],
  [1.65, 0, 1.45, 0.4, 0, 1.2, -0.14],
  [2.15, 0.15, -0.4, -5, 0, -0.1, -0.08],
  [3, -1.8, 1, -13, 0, 0, 0.13],
  [4, 1.25, 1.7, -21, 0, -0.36, 0],
  [4.65, -0.8, 1.1, -23, 0, -0.2, -0.06],
  [5.4, -4, 0.1, -36, 0, -0.5, -0.22],
  [6.35, 1.1, -0.6, -48, 0, 0, 0.05],
  [6.95, 1, 1.4, -53, 0, 0.25, 0.14],
  [8, 0, 0, -68, 0, 0, 0],
  [10.7, -0.55, 0.4, -68, 0, 0.05, -0.055],
  [13.4, 0.45, 0, -68, 0, 0, 0.015],
  // Close on the crossbar for the break, then pull back while the spoon
  // turns, to the whole oiled spoon.
  [15, 0, 1.2, -76.2, 0, 0.84, 0],
  [16.3, 2, 0.45, -71.8, 0, 0.3, 0.1],
  [17.45, 0.25, 0.1, -70.6, 0, 0, 0],
  [18.1, -2, 0.5, -78, 0, 0, -0.12],
  [19.5, 0, 0.05, -105, 0.5, 0.1, 0.09],
  [20.6, 0.6, 0.2, -127, 0, 0, -0.13],
  [22, 0, 0.2, -142, 0, 0.25, 0],
];

export function makeFlightCamera() {
  const samples = shots.map((row) => new THREE.Vector3(...row.slice(1, 4)));
  const rail = new THREE.CatmullRomCurve3(samples, false, "catmullrom", 0.32);
  const subject = new THREE.Vector3();
  const eye = new THREE.Vector3(),
    aim = new THREE.Vector3(),
    near = new THREE.Vector3(),
    far = new THREE.Vector3();
  const at = (d: number, out: THREE.Vector3) => strand.getPointAt(clamp(d / length, 0, 1), out);
  const windowAt = (p: number, start: number, inAt: number, outAt: number, end: number) =>
    sm(p, start, inAt) * (1 - sm(p, outAt, end));

  return function chase(
    p: number,
    d: number,
    camera: THREE.PerspectiveCamera,
    pointer: THREE.Vector2,
    vertical: number,
  ) {
    const i = Math.max(
      0,
      Math.min(
        shots.length - 2,
        shots.findLastIndex((row) => row[0] <= p),
      ),
    );
    const a = shots[i],
      b = shots[i + 1];
    const u = (p - a[0]) / (b[0] - a[0]);
    const blend = (axis: number) => THREE.MathUtils.lerp(a[axis], b[axis], sm(u, 0, 1));
    rail.getPoint((i + u) / (shots.length - 1), camera.position);
    subject.set(blend(4), blend(5), camera.position.z - 10);
    const bank = blend(6);
    // Pull off the wire at the stills. Hold the photo in view, then intercept
    // the same traveling ember again as it leads us into the next shot.
    const weight =
      windowAt(p, 1.48, 2.04, 3.12, 3.96) +
      windowAt(p, 4.18, 4.97, 5.75, 6.35) +
      windowAt(p, 6.43, 6.99, 7.32, 8) +
      windowAt(p, 17.56, 18.36, 21.2, 22);
    const gallery = windowAt(p, 7.7, 8.5, 13.65, 14.95);
    at(d, aim);
    at(d - 5.8, eye);
    at(d - 9, near);
    at(d + 4.5, far);
    // Look through the turn. Bank into its horizontal curvature in either
    // scroll direction without accumulating roll or moving the horizon at rest.
    const entering = Math.atan2(aim.x - near.x, near.z - aim.z);
    const leaving = Math.atan2(far.x - eye.x, eye.z - far.z);
    const roll = clamp((entering - leaving) * 0.62, -0.44, 0.44) * sm(p, 1.79, 2.26);
    const side = Math.sin(d * 0.32) * 0.5;
    const rise = 1 - sm(p, 1.8, 2.23);
    eye.x += side * (1 - rise);
    eye.y += 1.08 + 1.45 * rise;
    eye.z += 1.18 * rise;
    aim.y += 0.37;
    aim.lerp(far, 0.09);
    camera.position.x += gallery * aim.x * 0.51 * Math.min(1, camera.aspect);
    camera.position.y += gallery * aim.y * 0.26;
    subject.z = lerp(subject.z, -74.35, gallery);
    camera.position.lerp(eye, weight);
    camera.position.y += 1.4 * windowAt(p, 1.36, 1.81, 1.85, 2.16);
    // Look up the vertical run before moving onto it. Waiting for the camera
    // to reach the wire lets the top of the bend slip above the screen.
    const lift = windowAt(p, 1.22, 1.64, 2.04, 2.3);
    subject.lerp(aim, Math.max(weight, lift));
    const parallax =
      (1 - 0.55 * sm(p, 0.65, 2)) * (1 - weight * 0.55) * (1 - 0.86 * windowAt(p, 1, 1.58, 1.96, 2.35));
    camera.position.x += 1.38 * pointer.x * parallax;
    camera.position.y += 1.18 * pointer.y * parallax;
    subject.x -= pointer.x * 0.24;
    subject.y -= pointer.y * 0.24 + vertical * (1 - weight * 0.68);
    camera.lookAt(subject);
    camera.rotateZ(lerp(bank, roll, weight));
    return weight;
  };
}
