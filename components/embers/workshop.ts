import * as THREE from "three";
import { getProject } from "@/content/projects";
import type { ProjectImage } from "@/content/types";
import imageLoader from "@/lib/imageLoader";
import { makeFlightCamera } from "./route";
import { photoStops } from "./timeline";
import { NOISE } from "@/components/gl/shaders/noise";

// Sections across the bowl, neck, crossbar and flared handle, read from
// the overhead view. Each row gives height, half-width, thickness and scoop.
function carvedSpoon() {
  const profile = [
    [-3.3, 0.002, 0.02, 0],
    [-3.23, 0.34, 0.16, 0.01],
    [-3.03, 0.65, 0.28, 0.14],
    [-2.7, 0.87, 0.36, 0.39],
    [-2.25, 0.97, 0.4, 0.59],
    [-1.84, 0.9, 0.36, 0.51],
    [-1.51, 0.74, 0.27, 0.31],
    [-1.17, 0.48, 0.19, 0.08],
    [-0.93, 0.29, 0.148, 0],
    [-0.68, 0.21, 0.138, 0],
    [0.68, 0.17, 0.12, 0],
    [0.73, 0.56, 0.13, 0],
    [0.8, 0.62, 0.14, 0],
    [1.02, 0.62, 0.14, 0],
    [1.1, 0.56, 0.13, 0],
    [1.15, 0.17, 0.12, 0],
    [2.06, 0.21, 0.13, 0],
    [2.58, 0.31, 0.16, 0],
    [3.18, 0.62, 0.18, 0],
    [3.27, 0.62, 0.18, 0],
    [3.28, 0.001, 0.001, 0],
  ];
  const vertices: number[] = [],
    hollows: number[] = [],
    indices: number[] = [];
  const sides = 80;
  for (let i = 0; i < profile.length - 1; i++) {
    for (let row = 0; row < 6; row++) {
      const [y, w, h, scoop] = profile[i].map((v, j) => THREE.MathUtils.lerp(v, profile[i + 1][j], row / 6));
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides;
        const curve = y < -0.75 ? 1 : 0.42;
        const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** curve;
        const z = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** curve;
        const hollow = z > 0 ? scoop * (1 - x * x) ** 1.75 : 0;
        // Flat from the side like the real spoon: only the bowl is hollowed.
        vertices.push(x * w, y, z * h - hollow);
        hollows.push(hollow);
        if (!i && !row) continue;
        const k = vertices.length / 3 - 1,
          next = j === sides - 1 ? k + 1 - sides : k + 1;
        indices.push(k - sides, k, next, next, next - sides, k - sides);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("hollow", new THREE.Float32BufferAttribute(hollows, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function timber() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      attribute float hollow;
      varying vec3 p,n,v;
      varying float depth;
      void main(){
        p=position;
        depth=hollow;
        n=normalMatrix*normal;
        vec4 point=modelViewMatrix*vec4(position,1.);
        v=-point.xyz;
        gl_Position=projectionMatrix*point;
      }`,
    fragmentShader: `
      varying vec3 p,n,v;
      varying float depth;
      ${NOISE}
      void main(){
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(v);
        float rings=length(vec2(p.x*.93+.14*sin(p.y),p.z*.75+.34));
        float wood=sin(63.*rings+fbm(p.xy*vec2(4.,.88))*6.);
        float pores=vnoise(p.xy*vec2(140.,13.));
        vec3 base=mix(vec3(.42,.16,.05),vec3(.98,.66,.34),.47+wood*.24+pores*.29);
        // A warm key from the upper left, red light from the sunset behind,
        // and a dark side, so the form reads as carved and rounded.
        vec3 L=normalize(vec3(-.72,.62,.7));
        float key=max(dot(N,L),0.);
        float wrap=max(dot(N,L)*.5+.5,0.);
        float bowl=1.-.45*smoothstep(0.,.5,depth);
        vec3 color=base*(.14+1.1*pow(key,1.5)+.16*wrap)*bowl;
        // Oiled finish: a tight highlight and a broad sheen.
        vec3 H=normalize(L+V);
        float spec=pow(max(dot(N,H),0.),70.)*.75+pow(max(dot(N,H),0.),12.)*.12;
        color+=vec3(1.,.86,.68)*spec*(1.-.5*smoothstep(0.,.5,depth));
        float edge=pow(1.-abs(dot(N,V)),3.);
        color+=vec3(1.,.16,.03)*edge*.55;
        color+=vec3(.26,.03,.01)*max(0.,-dot(N,L))*.8;
        gl_FragColor=vec4(color,1.);
      }`,
  });
}

// A bar of light in the photo's plane, centred at (x, y) and turned by `angle`.
function bar(length: number, thickness: number, material: THREE.Material, x: number, y: number, angle = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, thickness), material);
  mesh.position.set(x, y, 0.03);
  mesh.rotation.z = angle;
  return mesh;
}

// A chevron pointing along +x with its tip at the origin.
function chevron(size: number, thickness: number, material: THREE.Material) {
  const group = new THREE.Group();
  const reach = size / 2;
  group.add(bar(size, thickness, material, -reach * Math.SQRT1_2, reach * Math.SQRT1_2, (3 * Math.PI) / 4));
  group.add(bar(size, thickness, material, -reach * Math.SQRT1_2, -reach * Math.SQRT1_2, (-3 * Math.PI) / 4));
  return group;
}

const glowing = (r: number, g: number, b: number, opacity: number) =>
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(r, g, b),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

/**
 * The frame that says "open me": glowing corner brackets and a fine outline around the photo,
 * like the portal round the drilled block, and a pair of double chevrons either side pointing
 * in. Brighter than white, so the bloom gives them their glow.
 */
function ornament(width: number, height: number) {
  const group = new THREE.Group();
  const lines = glowing(1.35, 0.12, 0.05, 0.85);
  const outline = glowing(1.1, 0.08, 0.03, 0.32);
  const arrows = glowing(1.5, 0.16, 0.06, 0.8);
  const thin = 0.022;
  const gap = 0.09;
  const w = width / 2 + gap;
  const h = height / 2 + gap;
  group.add(bar(2 * w, thin * 0.7, outline, 0, h), bar(2 * w, thin * 0.7, outline, 0, -h));
  group.add(bar(2 * h, thin * 0.7, outline, -w, 0, Math.PI / 2), bar(2 * h, thin * 0.7, outline, w, 0, Math.PI / 2));
  const brackets = new THREE.Group();
  const arm = Math.min(width, height) * 0.16;
  const out = 0.22;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = sx * (width / 2 + out);
      const cy = sy * (height / 2 + out);
      const corner = new THREE.Group();
      corner.add(bar(arm, thin * 2, lines, cx - (sx * arm) / 2 + (sx * thin), cy));
      corner.add(bar(arm, thin * 2, lines, cx, cy - (sy * arm) / 2 + (sy * thin), Math.PI / 2));
      corner.userData.at = new THREE.Vector2(sx, sy);
      brackets.add(corner);
    }
  }
  group.add(brackets);
  // The outline that bursts outward when the photo is picked.
  const flare = glowing(2.4, 0.9, 0.45, 0);
  const burst = new THREE.Group();
  burst.add(bar(2 * w, thin * 1.4, flare, 0, h), bar(2 * w, thin * 1.4, flare, 0, -h));
  burst.add(bar(2 * h, thin * 1.4, flare, -w, 0, Math.PI / 2), bar(2 * h, thin * 1.4, flare, w, 0, Math.PI / 2));
  burst.visible = false;
  group.add(burst);
  const sides = [-1, 1].map((side) => {
    const pair = new THREE.Group();
    const near = chevron(0.34, thin * 2.2, arrows);
    const far = chevron(0.26, thin * 1.8, arrows);
    far.position.x = -0.26;
    far.scale.setScalar(0.9);
    pair.add(near, far);
    // The left pair points right, the right pair points left: both at the photo.
    pair.rotation.z = side < 0 ? 0 : Math.PI;
    group.add(pair);
    return pair;
  });
  return {
    group,
    brackets,
    sides,
    arrows,
    lines,
    outline,
    burst,
    flare,
    width,
    height,
    rest: { lines: lines.color.clone(), outline: outline.color.clone() },
  };
}

const hot = new THREE.Color(3.2, 2.1, 1.4);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
// A sharp tap toward the photo and a soft float back out, over and over.
const tap = (t: number) => 1 - Math.abs(Math.cos(t));

// Which build photo a print shows: the stage, and the photo within it.
export type PhotoRef = { stage: number; photo: number };

// Project photos are actual surfaces in the flight path, with their original proportions.
// Each one is tagged with the photo it shows, so a click on it can open that photo's notes.
function print(image: ProjectImage, height: number, loads: Promise<unknown>[], ref: PhotoRef) {
  let settle!: (value?: unknown) => void;
  loads.push(new Promise((resolve) => (settle = resolve)));
  // A missing photo must not hold up the loader: it settles either way.
  const map = new THREE.TextureLoader().load(imageLoader({ src: image.src, width: 1080 }), settle, undefined, settle);
  map.anisotropy = 4;
  const width = (height * image.width) / image.height;
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }),
  );
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.065, height + 0.065, 0.09),
    new THREE.MeshBasicMaterial({ color: 0xff6839 }),
  );
  edge.position.z = -0.052;
  print.add(edge);
  const frame = ornament(width, height);
  print.add(frame.group);
  print.userData = { photo: ref, edge: edge.material, frame };
  return print;
}

type Cursor = Record<"cursorOrigin" | "cursorDir" | "cursorHover" | "cursorEnergy", THREE.IUniform>;

function field(random: () => number, time: THREE.IUniform<number>, count: number, cursor: Cursor) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.56, 0.55, 0, 0.56, 0.55, 0, 0, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const origins = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    origins.set([(random() - 0.5) * 33, random(), random() * 32, random()], i * 4);
  }
  geometry.setAttribute("origin", new THREE.InstancedBufferAttribute(origins, 4));
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time, green: { value: 0 }, sink: { value: 0 }, ...cursor },
    vertexShader: `
      attribute vec4 origin;
      uniform float sink;
      uniform vec3 cursorOrigin,cursorDir;
      uniform float cursorHover,cursorEnergy;
      varying float intensity;
      uniform float time;
      void main(){
        float z=mod(origin.z+cameraPosition.z,32.);
        float x=origin.x, h=position.y;
        float depth=cameraPosition.z-z;
        float y=-3.9+.42*sin(x*.84+depth*.38)+.22*sin(depth*1.16-x*.4)+.25*origin.w-sink;
        float wind=sin(x+depth*.35+time*.76)+.55*sin(depth*2.+origin.y*15.+time*.5);
        vec3 p=vec3(x+.024*position.x+h*h*(wind*.28+.2), y+h*(.43+origin.y*.86),depth);
        // Blades bend away from the cursor, tips the most.
        vec3 reach=vec3(x,y+.3,depth)-cursorOrigin;
        vec3 aside=reach-cursorDir*max(dot(reach,cursorDir),0.);
        float gap=length(aside.xz);
        p.xz+=aside.xz/max(gap,1e-3)*exp(-dot(aside,aside)/2.6)*h*h*(.45+cursorEnergy*1.3)*cursorHover;
        intensity=(.16+pow(h,1.6))*(.27+.75*origin.w)*(1.-smoothstep(4.,32.,z));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying float intensity;
      uniform float green;
      void main(){gl_FragColor=vec4(mix(vec3(1.,.19,.057),vec3(.12,.78,.35),green)*intensity,1.);}
    `,
  });
  const blades = new THREE.Mesh(geometry, mat);
  blades.frustumCulled = false;
  return blades;
}

export function workshop(random: () => number, time: THREE.IUniform<number>, lite: boolean, cursor: Cursor) {
  const world = new THREE.Group();
  const loads: Promise<unknown>[] = [];
  const wood = timber();
  const spoon = new THREE.Mesh(carvedSpoon(), wood);
  const project = getProject("wooden-spoon")!;
  const stages = project.process!.stages;
  const plan = print(stages[0].images[0], 4.7, loads, { stage: 0, photo: 0 });
  plan.position.set(0, 0, -31);
  // The drilled block opens the build, before any carving.
  const frame = print(stages[0].images[1], 6, loads, { stage: 0, photo: 1 });
  frame.position.set(0.3, 0.32, -57);
  const carousel = new THREE.Group();
  carousel.position.set(0, 0, -80);
  const prints = stages.map(({ images }, i) => {
    const shown = [0, 1, 1, 2, 0][i];
    const photo = print(images[shown], 3.95, loads, { stage: i, photo: shown });
    carousel.add(photo);
    return photo;
  });
  const fieldMesh = field(random, time, lite ? 16000 : 46000, cursor);
  const moveCamera = makeFlightCamera();
  world.add(plan, frame, carousel, fieldMesh, spoon);

  const portal = new THREE.Group();
  const rim = new THREE.MeshBasicMaterial({ color: 0xff451a });
  const band = new THREE.BoxGeometry(0.047, 8, 0.055);
  for (let i = 0; i < 3; i++) {
    for (let side = 0; side < 4; side++) {
      const bar = new THREE.Mesh(band, rim);
      const angle = side * Math.PI * 0.5;
      bar.rotation.z = angle;
      bar.position.set(4 * Math.cos(angle), 4 * Math.sin(angle), -57.6 - i * 0.75);
      portal.add(bar);
    }
  }
  world.add(portal);
  const sm = THREE.MathUtils.smoothstep;

  function update(
    p: number,
    d: number,
    camera: THREE.PerspectiveCamera,
    pointer: THREE.Vector2,
    aperture: number,
    vertical: number,
  ) {
    const following = moveCamera(p, d, camera, pointer, vertical);
    const t = time.value;
    const mobile = Math.min(1, 0.42 + aperture * 0.65);
    const green = sm(p, 1.88, 2.75) * (1 - sm(p, 4.6, 5.5));
    fieldMesh.visible = p > 1.6 && p < 20.6;
    fieldMesh.material.uniforms.sink.value = 18 * (1 - sm(p, 1.6, 2.58) + sm(p, 19.3, 20.6));
    fieldMesh.material.uniforms.green.value = green;
    plan.visible = p > 1.75 && p < 5.65;
    plan.rotation.set(-0.09, 0.23 * Math.sin(p * 2) + 0.07, 0.061 * Math.sin(t * 0.6));
    plan.scale.setScalar(mobile * sm(p, 1.75, 2.9));
    plan.position.x = 4.4 * sm(p, 4.5, 5.14);
    frame.visible = portal.visible = p > 5.05 && p < 7.6;
    portal.rotation.z = Math.sin(p * 2) * 0.25;
    const open = sm(p, 6.46, 7.22);
    frame.position.x = 0.3 - 6 * open;
    frame.rotation.set(0.08, Math.sin(p * 1.85) * 0.44 + open * 1.13, -0.09);
    frame.scale.setScalar(mobile * sm(p, 5.05, 5.56));
    portal.scale.x = portal.scale.y = sm(p, 5.05, 5.56);
    carousel.visible = p > 6.55 && p < 14.9;
    prints.forEach((photo, j) => {
      const distance = (photoStops[j] - p) / 1.35;
      const angle = distance * 1.82;
      photo.visible = Math.abs(distance) < 1.4;
      photo.position.set(5.6 * Math.sin(angle), Math.sin(angle * 1.4) * 0.63, 5.65 * Math.cos(angle));
      photo.rotation.set(0.033 * Math.sin(t), angle * 0.66 - 0.09, 0.045 * Math.cos(t * 0.6 + j));
      photo.scale.setScalar(mobile * (1 - sm(Math.abs(distance), 1, 1.4)));
    });
    // The frames breathe at rest. Hovered, the brackets lock on and the arrows bounce at the
    // photo; picked, the frame flashes, an outline bursts outward and the arrows shoot in.
    for (const [j, photo] of [plan, frame, ...prints].entries()) {
      const look = photo.userData.frame as ReturnType<typeof ornament>;
      const { brackets, sides, arrows, lines, outline, burst, flare, width, rest } = look;
      const hover = (photo.userData.hover as number) ?? 0;
      const lock = (photo.userData.lock as number) ?? -1;
      const press = (photo.userData.press as number) ?? -1;
      const breath = 0.5 + 0.5 * Math.sin(t * 2.4 + j * 1.3);

      // At rest the brackets hang loose, a little wide and turned; hovered, a spring snaps them
      // square and tight, just past their mark.
      const snap = (photo.userData.sight as number) ?? 0;
      // Picked: they slam in against the photo and spring back.
      const slam = press < 0 ? 0 : Math.exp(-press * 7) * Math.sin(Math.min(press * 18, Math.PI));
      const spread = 0.26 * (1 - snap) - 0.2 * slam;
      brackets.rotation.z = 0.13 * (1 - snap);
      for (const corner of brackets.children) {
        const at = corner.userData.at as THREE.Vector2;
        corner.position.set(at.x * spread, at.y * spread, 0);
      }

      // The arrows tap at the photo, the inner one first and the outer one a beat behind.
      const shoot = press < 0 ? 0 : clamp01(press / 0.22) ** 2;
      const reach = width / 2 + 0.5 + (0.12 * breath + 0.1) * (1 - hover);
      for (const [k, side] of sides.entries()) {
        side.position.x = (k ? 1 : -1) * reach;
        const [near, far] = side.children;
        near.position.x = hover * 0.2 * tap(t * 6.5) + 0.9 * shoot;
        far.position.x = -0.26 + hover * 0.2 * tap(t * 6.5 - 0.55) + 1.1 * shoot;
      }
      arrows.opacity = (0.45 + 0.35 * breath + 0.45 * hover) * (1 - shoot);

      // The flash: the frame runs white-hot and cools back to red.
      const flash = press < 0 ? 0 : Math.exp(-press * 5);
      // A quick glint as it locks: rises over a few frames rather than switching on.
      const glint = lock < 0 ? 0 : 0.6 * (lock * 12) * Math.exp(1 - lock * 12);
      lines.color.lerpColors(rest.lines, hot, Math.max(flash, glint));
      outline.color.lerpColors(rest.outline, hot, flash);
      lines.opacity = 0.7 + 0.3 * Math.max(hover, flash);
      outline.opacity = 0.32 + 0.6 * flash;

      // The burst: an outline that rings outward and fades.
      const ring = press < 0 ? 1 : clamp01(press / 0.55);
      burst.visible = ring < 1;
      burst.scale.setScalar(1 + 0.45 * (1 - (1 - ring) ** 3));
      flare.opacity = 0.95 * (1 - ring) ** 1.5;
    }
    spoon.visible = p > 6.8 && p < 18.8;
    spoon.position.set(0, 0.06 * Math.sin(t), -80);
    spoon.rotation.set(
      0.04,
      0.12 * Math.sin(t * 0.67) + Math.min(0, p - 15) * 0.92 + sm(p, 15, 17.45) * Math.PI * 2,
      // Upright for the crossbar close-up, then leaning back for the whole view.
      -0.58 + 0.56 * (sm(p, 13.6, 15) - sm(p, 15.6, 17.45)),
    );
    spoon.scale.setScalar(mobile * sm(p, 6.8, 7.66));
    return following;
  }
  function dispose() {
    const materials = new Set<THREE.Material>();
    const geometries = new Set<THREE.BufferGeometry>();
    world.traverse((item) => {
      if (item instanceof THREE.Mesh) {
        materials.add(item.material);
        geometries.add(item.geometry);
      }
    });
    for (const material of materials) {
      if (material instanceof THREE.MeshBasicMaterial) material.map?.dispose();
      material.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
  }
  // Every photo in the flight has loaded (or failed).
  const loaded = Promise.all(loads).then(() => undefined);
  return { world, update, dispose, loaded, photos: [plan, frame, ...prints] };
}
