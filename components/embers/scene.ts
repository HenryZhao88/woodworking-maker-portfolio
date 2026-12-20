import * as THREE from "three";
import { SimplexNoise } from "three/addons/math/SimplexNoise.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { detectQuality, tierSettings } from "@/lib/quality";
import {
  axisLight,
  axisVertex,
  charcoal,
  develop,
  dustFragment,
  dustVertex,
  fragmentVertex,
  light,
  screenVertex,
} from "./shaders";
import { emberDistance } from "./route";
import { thread } from "./thread";
import { makeRipples } from "./ripples";
import { makeBloom } from "./bloom";
import { lensDirt, makeLens } from "./lens";
import { workshop } from "./workshop";
import { duration, type TourFrame } from "./timeline";
import { funStats, markFun, markFunScene } from "./funBoot";

function chippedBlock(noise: SimplexNoise, index: number, segments: number) {
  const geometry = new THREE.BoxGeometry(2, 2, 2, segments, segments, segments);
  const points = geometry.attributes.position;
  const point = new THREE.Vector3();
  const inner = new THREE.Vector3();
  const radius = 0.38 + 0.12 * Math.sin(index * 77);
  for (let i = 0; i < points.count; i++) {
    point.fromBufferAttribute(points, i);
    const { x, y, z } = point;
    inner.copy(point).clampScalar(-1 + radius, 1 - radius);
    const chip =
      0.071 * noise.noise3d(x + index, y, z) +
      0.014 * noise.noise3d(x * 3, y * 3, z * 3) +
      0.007 * noise.noise3d(x * 10, y * 10, z * 10);
    point
      .sub(inner)
      .setLength(radius + chip)
      .add(inner);
    points.setXYZ(i, point.x + 0.09 * y * z, point.y, point.z + 0.13 * x);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A broken stone: a lumpy ball with a dozen flat cleavage faces sliced off at random,
 * so every block has its own irregular silhouette of facets and sharp-ish ridges.
 */
function fracturedRock(noise: SimplexNoise, index: number, detail: number) {
  let seed = Math.imul(index + 1, 0x9e3779b1);
  const rand = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0x6d2b79f5;
    seed = Math.imul(seed ^ (seed >>> 13), 0xc2b2ae35);
    return ((seed ^ (seed >>> 16)) >>> 0) / 4294967296;
  };
  const cuts = Array.from({ length: 9 + Math.floor(rand() * 5) }, () => {
    const normal = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    return { normal, depth: 0.52 + 0.34 * rand() };
  });
  // Weld the icosphere so the normals come out smooth across faces and crisp only at the cuts.
  const base = new THREE.IcosahedronGeometry(1, detail);
  base.deleteAttribute("normal");
  base.deleteAttribute("uv");
  const geometry = mergeVertices(base);
  base.dispose();
  const points = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i < points.count; i++) {
    point.fromBufferAttribute(points, i);
    const { x, y, z } = point;
    // Uneven bulk first, then slice: anything past a cleavage plane is pressed flat onto it.
    point.multiplyScalar(1 + 0.16 * noise.noise3d(x * 0.9 + index * 3.1, y * 0.9, z * 0.9));
    for (let pass = 0; pass < 2; pass++) {
      for (const { normal, depth } of cuts) {
        const over = point.dot(normal) - depth;
        if (over > 0) point.addScaledVector(normal, -over);
      }
    }
    // Weathering on top so the faces aren't glassy.
    const grain =
      0.022 * noise.noise3d(x * 4 + index, y * 4, z * 4) + 0.008 * noise.noise3d(x * 11, y * 11, z * 11);
    point.multiplyScalar(1.12 + grain);
    points.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function mountScene(
  canvas: HTMLCanvasElement,
  reduced: boolean,
  driver: { current: TourFrame | null },
  setEnabled: (enabled: boolean) => void,
) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!context) return;
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  const settings = tierSettings(detectQuality({ userAgent: navigator.userAgent, webgl: true }));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(53.13, 1, 0.1, 50);
  // Keep light brighter than white so the bloom pass can find it.
  const hdr =
    renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  // Depth of field and the anamorphic streak need the depth and the float targets; the light
  // tier skips them and keeps the rest of the lens.
  const glass = settings.postFx && hdr;
  const frame = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    // (left out entirely when unused: an explicit undefined replaces three's null and breaks it)
    ...(glass && { depthTexture: new THREE.DepthTexture(1, 1) }),
  });
  const bloom = makeBloom(renderer, frame.texture.type);
  const optics = glass ? makeLens(renderer, frame, camera, bloom.texture) : undefined;
  const dirt = lensDirt();
  const quad = new THREE.PlaneGeometry(2, 2);
  const pointer = new THREE.Vector2(-2, -2);
  const target = new THREE.Vector2();
  const offset = new THREE.Vector2();
  const drag = new THREE.Vector2();
  const span = new THREE.Vector2(1, 1);
  const focus = new THREE.Vector2();
  const time = { value: 0 };
  const travel = { value: 0 };
  const position = { value: 0 };
  const speed = { value: 0 };
  const scale = { value: 1 };
  // The cursor as a ray through the scene. The line, rocks, specks and grass
  // all lean away from it, harder when the mouse moves fast.
  const cursorRay = new THREE.Ray(new THREE.Vector3(0, 0, 1e4), new THREE.Vector3(0, 0, 1));
  const cursor = {
    cursorOrigin: { value: cursorRay.origin },
    cursorDir: { value: cursorRay.direction },
    cursorHover: { value: 0 },
    cursorEnergy: { value: 0 },
  };
  // Only the opening's rocks and specks: they are left behind after the dive.
  const cursorAmt = { value: 0 };
  const caster = new THREE.Raycaster();
  const aim = new THREE.Vector2();
  const lastAim = new THREE.Vector2();
  let water = makeRipples(1);
  let seed = 361;
  function random() {
    seed = (16807 * seed) % 2147483647;
    return seed / 2147483647;
  }

  const background = new THREE.ShaderMaterial({
    vertexShader: screenVertex,
    fragmentShader: light,
    depthWrite: false,
    uniforms: { time, travel, stage: position, focus: { value: focus }, span: { value: span } },
  });
  const sky = new THREE.Mesh(quad, background);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  const axes = new THREE.Mesh(
    quad,
    new THREE.ShaderMaterial({
      vertexShader: axisVertex,
      fragmentShader: axisLight,
      uniforms: { time },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  axes.position.z = 1.25;
  const filament = thread(time, cursor);
  scene.add(sky, axes, filament.line);

  const noise = new SimplexNoise({ random });
  const grit = new THREE.DataTexture(
    Uint8Array.from({ length: 256 * 256 * 4 }, () => random() * 256),
    256,
    256,
  );
  grit.wrapT = grit.wrapS = THREE.RepeatWrapping;
  grit.magFilter = THREE.LinearFilter;
  grit.minFilter = THREE.LinearMipmapLinearFilter;
  grit.generateMipmaps = true;
  grit.needsUpdate = true;
  const surface = new THREE.ShaderMaterial({
    vertexShader: fragmentVertex,
    fragmentShader: charcoal,
    uniforms: { grit: { value: grit }, travel, ...cursor },
  });
  // Angle, distance from the shaft, depth, dimensions and initial orientation.
  const orbit = [
    [21, 3.79, 0.45, 0.8, 0.91, 0.72, 0.54, 0.75, -0.37],
    [65, 3.65, -0.34, 0.98, 0.76, 0.84, 0.58, -0.65, -0.44],
    [111, 3.41, 0.49, 0.83, 0.91, 0.78, -0.32, 0.62, 0.42],
    [153, 3.86, -0.55, 0.81, 0.98, 0.71, 0.73, 0.41, -0.51],
    [198, 3.89, 0.24, 0.97, 0.78, 0.88, -0.51, -0.45, 0.19],
    [242, 3.6, -0.48, 0.87, 0.92, 0.84, 0.72, -0.42, 0.44],
    [287, 3.45, 0.35, 0.96, 0.81, 0.78, 0.42, 0.55, -0.33],
    [332, 3.71, -0.28, 0.79, 0.98, 0.88, -0.42, 0.87, 0.65],
  ];
  const blocks = orbit.map(([degrees, r, z, w, h, d, rx, ry, rz], index) => {
    const geometry = fracturedRock(noise, index, settings.postFx ? 22 : 12);
    const mesh = new THREE.Mesh(geometry, surface);
    scene.add(mesh);
    return { mesh, size: new THREE.Vector3(w, h, d), angle: THREE.MathUtils.degToRad(degrees), r, z, rx, ry, rz };
  });

  // 72 pieces drawn from the scene's seed, plus a denser swarm from their own
  // seed so the rest of the seeded scene keeps its layout.
  const seeded = 72;
  const heave = new Float32Array(orbit.length * 3);
  const sway = new Float32Array(orbit.length * 3);
  const chips = new THREE.InstancedMesh(chippedBlock(noise, 12, 5), surface, seeded + 120);
  chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const transform = new THREE.Object3D();
  const hash = (n: number) => (((Math.sin(n) * 43758.5453) % 1) + 1) % 1;
  // The small debris whirls around the light, inner pieces fastest, tumbling
  // as it goes, while the big blocks keep their slow drift.
  const debris = Array.from({ length: chips.count }, (_, i) => {
    let n = 0;
    const draw = i < seeded ? random : () => hash(i * 7.31 + ++n * 0.618);
    const angle = draw() * Math.PI * 2;
    const radius = 1.8 + 5.2 * draw();
    return {
      angle,
      radius,
      z: draw() * 4 - 2,
      size: 0.016 + 0.066 * draw() ** 4,
      tilt: [draw() * 5, draw() * 4, draw() * 6],
      spin: [0, 1, 2].map((k) => (hash(i + 0.1 * (k + 1)) - 0.5) * 3.2),
      orbit: (0.62 + 0.3 * hash(i + 0.4)) * (1.8 / radius) ** 0.75,
    };
  });
  // Each rock hangs on a soft, well-damped spring: the cursor eases it aside and it
  // drifts back over a couple of seconds, slow enough to read as weight.
  const nudge = new Float32Array(chips.count * 3);
  const drift = new Float32Array(chips.count * 3);
  const local = new THREE.Ray();
  const inverse = new THREE.Matrix4();
  const where = new THREE.Vector3();
  const away = new THREE.Vector3();
  function spring(state: Float32Array, speed: Float32Array, i: number, push: THREE.Vector3, stiffness: number, damping: number, dt: number) {
    const settle = Math.exp(-damping * dt);
    for (let k = 0; k < 3; k++) {
      const j = i * 3 + k;
      speed[j] = (speed[j] + (push.getComponent(k) - state[j] * stiffness) * dt) * settle;
      state[j] += speed[j] * dt;
    }
  }
  // Push away from the cursor's ray, strongest right under it.
  // `body` is the object's rough radius, so the push starts at its surface
  // rather than its center.
  function shove(point: THREE.Vector3, ray: THREE.Ray, reach: number, strength: number, body = 0) {
    away.subVectors(point, ray.origin);
    away.addScaledVector(ray.direction, -away.dot(ray.direction));
    const gap = away.length();
    const edge = Math.max(0, gap - body);
    return away.multiplyScalar((strength * Math.exp(-(edge * edge) / reach)) / Math.max(gap, 0.001));
  }
  function placeDebris(t: number, dt: number) {
    inverse.copy(chips.matrixWorld).invert();
    local.copy(cursorRay).applyMatrix4(inverse);
    local.direction.normalize();
    for (let i = 0; i < debris.length; i++) {
      const { angle, radius, z, size, tilt, spin, orbit } = debris[i];
      const a = angle + t * orbit;
      where.set(Math.cos(a) * radius, Math.sin(a) * radius, z);
      spring(nudge, drift, i, shove(where, local, 0.55, 9 * cursorAmt.value), 7, 3.7, dt);
      const x = nudge[i * 3],
        y = nudge[i * 3 + 1],
        w = nudge[i * 3 + 2];
      transform.position.set(where.x + x, where.y + y, where.z + w);
      transform.scale.setScalar(size);
      transform.rotation.set(tilt[0] + t * spin[0] + y * 3, tilt[1] + t * spin[1] + x * 3, tilt[2] + t * spin[2] + w * 3);
      transform.updateMatrix();
      chips.setMatrixAt(i, transform.matrix);
    }
    chips.instanceMatrix.needsUpdate = true;
  }
  scene.add(chips);

  const dust = new THREE.BufferGeometry();
  const count = settings.particles * 2;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[3 * i] = (random() - 0.5) * (i % 2 ? 30 : 10);
    positions[3 * i + 2] = random() * 13 - 7;
    seeds[i] = random();
  }
  dust.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  dust.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
  const sparks = new THREE.ShaderMaterial({
    vertexShader: dustVertex,
    fragmentShader: dustFragment,
    uniforms: { time, travel, scale, ...cursor, cursorAmt },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(dust, sparks);
  particles.frustumCulled = false;
  scene.add(particles);
  let tour: ReturnType<typeof workshop> | undefined;
  frame.texture.generateMipmaps = true;
  frame.texture.minFilter = THREE.LinearMipmapLinearFilter;

  const finish = new THREE.ShaderMaterial({
    vertexShader: screenVertex,
    fragmentShader: develop,
    defines: optics ? { LENS_FX: "" } : {},
    uniforms: {
      frame: { value: frame.texture },
      bloom: { value: bloom.texture },
      dirt: { value: dirt },
      dof: { value: optics?.dof ?? null },
      streak: { value: optics?.streak ?? null },
      ripples: { value: water.map },
      pointer: { value: pointer },
      drag: { value: drag },
      span: { value: span },
      time,
      travel,
      speed,
    },
  });
  const composite = new THREE.Mesh(quad, finish);
  composite.frustumCulled = false;
  const screenCamera = new THREE.Camera();
  let last = 0;
  let visible = true;
  let disposed = false;
  // Frames still to time once the flight is prepared (the first one absorbs the compile).
  let warming = 0;
  let warmTime = 0;
  // Behind the loader: wait for the flight's photos, upload them, and compile every shader now,
  // including the scenes far down the page, so nothing stalls the first time it scrolls into view.
  function prepare(built: ReturnType<typeof workshop>) {
    built.loaded.then(() => {
      if (disposed) return;
      const hidden: THREE.Object3D[] = [];
      scene.traverse((item) => {
        if (!item.visible) {
          hidden.push(item);
          item.visible = true;
        }
      });
      // compileAsync gathers the programs synchronously, so visibility can be restored at once.
      const compiled = renderer.compileAsync(scene, camera);
      for (const item of hidden) item.visible = false;
      built.world.traverse((item) => {
        if (item instanceof THREE.Mesh && !Array.isArray(item.material)) {
          const map = (item.material as THREE.MeshBasicMaterial).map;
          if (map) renderer.initTexture(map);
        }
      });
      compiled.then(() => {
        if (disposed) return;
        markFun("tour");
        warming = 13;
        warmTime = 0;
      });
    });
  }
  let aperture = 1;
  let vertical = 0;
  let height = 1;
  let width = 1;
  function render(now: number) {
    // The scroll rail follows elapsed time, even when a frame was dropped.
    // Only the ambient simulation needs a bounded integration step.
    const elapsed = last ? Math.max(0, (now - last) / 1000) : 1 / 60;
    const dt = Math.min(elapsed, 0.08);
    last = now;
    if (warming > 0) {
      if (warming <= 12) warmTime += elapsed;
      if (--warming === 0) {
        funStats.warmupFrameMs = (warmTime / 12) * 1000;
        markFun("warmup");
      }
    }
    time.value += reduced ? 0 : dt;
    const t = time.value;
    const renderStory = driver.current;
    const previous = position.value;
    if (renderStory && !reduced) {
      if (!tour) {
        tour = workshop(random, time, !settings.postFx, cursor);
        scene.add(tour.world);
        prepare(tour);
      }
      const distance = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const goal = THREE.MathUtils.clamp(window.scrollY / distance, 0, 1) * duration;
      position.value = THREE.MathUtils.damp(previous, goal, 7.5, elapsed);
      if (Math.abs(position.value - goal) < 0.0001) position.value = goal;
      renderStory(position.value, elapsed);
    } else {
      position.value = 0;
    }
    const p = position.value;
    const d = emberDistance(p);
    travel.value = THREE.MathUtils.smoothstep(p, 1.42, 2.05);
    const flight = travel.value;
    offset.lerp(target, 1 - Math.exp(-5.5 * dt));
    const x = offset.x,
      y = offset.y;
    const lastZ = camera.position.z;
    let following = 0;
    if (tour) tour.world.visible = !!renderStory && p > 0.9;
    if (tour && renderStory) {
      following = tour.update(p, d, camera, offset, aperture, vertical);
      lift(dt);
    }
    else {
      camera.position.set(1.38 * x, 1.18 * y, 10);
      camera.lookAt(-x * 0.24, -y * 0.24 - vertical, 0);
    }
    const velocity = (Math.abs(lastZ - camera.position.z) + 3 * Math.abs(previous - p)) / Math.max(elapsed, 0.001);
    speed.value = renderStory ? THREE.MathUtils.damp(speed.value, Math.min(1, velocity / 26), 10, elapsed) : 0;
    // Widen the view in the turns and settle back to the original lens at each print.
    const fov = 53.13 + following * (5 + 11 * speed.value);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    filament.update(p, d, camera, canvas.height);
    focus.set(0.5 + (0.021 * x) / span.x, 0.5 + (0.021 * y) / span.y + vertical * 0.1);
    blocks.forEach(({ mesh, angle, r, z, rx, ry, rz }, i) => {
      mesh.visible = p < 2.16;
      const phase = t * 0.24 + i * 2.4;
      const azimuth = angle + 0.043 * Math.sin(phase) + flight * 0.39;
      const radius = r + 0.121 * Math.cos(phase) + flight * 1.5;
      mesh.position.set(Math.cos(azimuth) * radius * 1.06, Math.sin(azimuth) * radius, z + 0.21 * Math.sin(phase));
      mesh.position.multiplyScalar(aperture);
      // The big blocks drift off when the cursor comes near and roll as they
      // go, then float back to their place once it leaves.
      spring(heave, sway, i, shove(mesh.position, cursorRay, 0.9, 7 * cursorAmt.value * (1 + 1.2 * cursor.cursorEnergy.value), 0.5), 5.5, 3.3, dt);
      mesh.position.x += heave[i * 3];
      mesh.position.y += heave[i * 3 + 1];
      mesh.position.z += heave[i * 3 + 2];
      mesh.rotation.set(
        rx + 0.19 * Math.sin(phase) - heave[i * 3 + 1] * 0.9,
        ry + 0.25 * Math.cos(phase) + flight + heave[i * 3] * 0.9,
        rz + 0.14 * Math.sin(phase * 0.7),
      );
    });
    // The cursor as a ray through the scene, eased so it sweeps rather than jumps.
    const hovering = pointer.x >= 0 && !!renderStory;
    lastAim.copy(aim);
    if (hovering) aim.lerp(target, 1 - Math.exp(-18 * dt));
    camera.updateMatrixWorld();
    caster.setFromCamera(aim, camera);
    cursorRay.copy(caster.ray);
    // Energy rises quickly with mouse speed and dies away slowly.
    const sweep = Math.min(1, lastAim.distanceTo(aim) / Math.max(dt, 0.001) / 3);
    const energy = cursor.cursorEnergy;
    energy.value = THREE.MathUtils.damp(energy.value, sweep, sweep > energy.value ? 14 : 2.5, dt);
    cursor.cursorHover.value = THREE.MathUtils.damp(cursor.cursorHover.value, hovering ? 1 : 0, 6, dt);
    cursorAmt.value = cursor.cursorHover.value * (1 - flight) * (0.7 + 1.6 * energy.value);
    // The small rocks belong to the opening: the camera flies through them
    // and leaves them behind instead of carrying them along.
    chips.visible = p < 2.3;
    chips.rotation.z = flight * 0.64;
    chips.rotation.x = Math.sin(p * 0.6) * 0.37;
    chips.scale.setScalar(1 - flight * 0.46);
    chips.updateMatrixWorld();
    if (chips.visible) placeDebris(t, dt);
    renderer.setRenderTarget(frame);
    renderer.render(scene, camera);
    bloom.render(frame.texture);
    optics?.render(dt, 1 - travel.value, Math.max(1, camera.position.z));
    water.update(dt);
    renderer.setRenderTarget(null);
    renderer.render(composite, screenCamera);
    drag.multiplyScalar(Math.exp(-10 * dt));
    // The camera moves on scroll too, so what's under the pointer is checked every frame.
    if (tour) highlight();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    width = w;
    height = h;
    const dpr = Math.min(devicePixelRatio, settings.dprMax, Math.sqrt(3200000 / (w * h)));
    renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
    frame.setSize(canvas.width, canvas.height);
    bloom.setSize(canvas.width, canvas.height);
    optics?.setSize(canvas.width, canvas.height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    aperture = Math.min(1, (w / h) * 0.9);
    axes.scale.setScalar(4.4 * aperture);
    vertical = Math.max(0, 1 - w / h) * 1.1;
    for (const { mesh, size } of blocks) {
      mesh.scale.copy(size).multiplyScalar(aperture);
    }
    span.set(w / (h * aperture), 1 / aperture);
    scale.value = Math.max(0.7, Math.min(w, h) / 910) * dpr;
    water.map.dispose();
    water = makeRipples(THREE.MathUtils.clamp(w / h, 0.25, 4));
    finish.uniforms.ripples.value = water.map;
    render(performance.now());
    canvas.style.opacity = "1";
  }

  const next = new THREE.Vector2();
  const delta = new THREE.Vector2();
  // The build photos in the flight are clickable: a click opens that photo's notes (the same
  // description as on the Normal site). Hovering one lights its frame and shows a pointer.
  const picker = new THREE.Raycaster();
  const pick = new THREE.Vector2();
  const hover = { x: -1, y: -1, down: { x: 0, y: 0 } };
  let lit: THREE.Object3D | null = null;
  const shown = (item: THREE.Object3D) => {
    for (let o: THREE.Object3D | null = item; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  function photoAt(x: number, y: number) {
    if (!tour || !driver.current || x < 0) return null;
    const box = canvas.getBoundingClientRect();
    pick.set(((x - box.left) / box.width) * 2 - 1, -((y - box.top) / box.height) * 2 + 1);
    picker.setFromCamera(pick, camera);
    let hit: THREE.Object3D | null | undefined = picker.intersectObjects(tour.photos.filter(shown), true)[0]?.object;
    while (hit && !hit.userData.photo) hit = hit.parent;
    return hit ?? null;
  }
  const interactive = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest("a, button, dialog, summary, input, select, textarea, label");
  function highlight() {
    const next = photoAt(hover.x, hover.y);
    if (next === lit) return;
    lit = next;
    document.documentElement.style.cursor = next ? "pointer" : "";
  }
  // Hovered photos ease forward: a touch larger, a touch brighter, the frame warming up.
  const restEdge = new THREE.Color(0xff6839);
  const warmEdge = new THREE.Color(0xffc79a);
  function lift(dt: number) {
    for (const photo of tour!.photos) {
      const h = (photo.userData.hover = THREE.MathUtils.damp(photo.userData.hover ?? 0, photo === lit ? 1 : 0, 6, dt));
      if (h < 1e-4) continue;
      const eased = h * h * (3 - 2 * h);
      photo.scale.multiplyScalar(1 + 0.05 * eased);
      (photo.material as THREE.MeshBasicMaterial).color.setScalar(1 + 0.14 * eased);
      (photo.userData.edge as THREE.MeshBasicMaterial).color.lerpColors(restEdge, warmEdge, eased);
    }
  }
  // Where a photo sits on screen, so the notes can open out of it.
  const corner = new THREE.Vector3();
  function screenRect(photo: THREE.Mesh) {
    const box = canvas.getBoundingClientRect();
    const { min, max } = photo.geometry.boundingBox ?? (photo.geometry.computeBoundingBox(), photo.geometry.boundingBox!);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [x, y] of [[min.x, min.y], [max.x, min.y], [min.x, max.y], [max.x, max.y]]) {
      corner.set(x, y, 0);
      photo.localToWorld(corner).project(camera);
      const sx = box.left + ((corner.x + 1) / 2) * box.width;
      const sy = box.top + ((1 - corner.y) / 2) * box.height;
      left = Math.min(left, sx);
      right = Math.max(right, sx);
      top = Math.min(top, sy);
      bottom = Math.max(bottom, sy);
    }
    return { left, top, width: right - left, height: bottom - top };
  }
  function track(e: PointerEvent) {
    if (e.type === "pointerdown") hover.down = { x: e.clientX, y: e.clientY };
    const over = e.pointerType === "mouse" && !interactive(e.target);
    hover.x = over ? e.clientX : -1;
    hover.y = over ? e.clientY : -1;
  }
  function choose(e: MouseEvent) {
    // A drag or a tap on the page's own controls isn't a pick.
    if (interactive(e.target) || Math.hypot(e.clientX - hover.down.x, e.clientY - hover.down.y) > 8) return;
    const photo = photoAt(e.clientX, e.clientY) as THREE.Mesh | null;
    if (photo)
      window.dispatchEvent(
        new CustomEvent("flight:photo", { detail: { ...photo.userData.photo, from: screenRect(photo) } }),
      );
  }

  function move(e: PointerEvent) {
    track(e);
    next.set(e.clientX / width, 1 - e.clientY / height);
    const tap = e.type === "pointerdown";
    if (pointer.x < 0 || tap) pointer.copy(next);
    water.disturb(pointer, next, tap);
    drag.addScaledVector(delta.subVectors(next, pointer).multiply(span), 1.7).clampLength(0, 0.037);
    target.copy(next).multiplyScalar(2).subScalar(1);
    pointer.copy(next);
  }
  function leave() {
    hover.x = hover.y = -1;
    target.set(0, 0);
    pointer.set(-2, -2);
  }
  function release(e: PointerEvent) {
    if (e.pointerType !== "mouse") leave();
  }
  function activity() {
    renderer.setAnimationLoop(!reduced && visible && !document.hidden ? render : null);
  }
  function lost() {
    setEnabled(false);
    visible = false;
    canvas.style.opacity = "0";
    activity();
  }
  function restored() {
    visible = true;
    optics?.refocus();
    resize();
    activity();
    setEnabled(!reduced);
  }
  resize();
  activity();
  setEnabled(!reduced);
  // The first frame is on screen. With reduced motion the flight never builds, so stop waiting.
  if (reduced) markFunScene();
  else markFun("scene");
  window.addEventListener("resize", resize);
  if (!reduced) {
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", leave);
    window.addEventListener("click", choose);
    document.documentElement.addEventListener("pointerleave", leave);
  }
  document.addEventListener("visibilitychange", activity);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  return () => {
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerdown", move);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", leave);
    window.removeEventListener("click", choose);
    document.documentElement.style.cursor = "";
    document.documentElement.removeEventListener("pointerleave", leave);
    document.removeEventListener("visibilitychange", activity);
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
    for (const block of blocks) block.mesh.geometry.dispose();
    chips.geometry.dispose();
    chips.dispose();
    filament.dispose();
    bloom.dispose();
    optics?.dispose();
    for (const resource of [
      dirt,
      quad,
      frame,
      grit,
      water.map,
      background,
      axes.material,
      surface,
      dust,
      sparks,
      finish,
    ])
      resource.dispose();
    renderer.dispose();
    tour?.dispose();
  };
}
