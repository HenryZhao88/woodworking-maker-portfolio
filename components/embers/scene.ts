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
      still: { value: 0 },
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
  // Where the scroll rail put the camera last frame, before any zoom toward a photo.
  let railZ = 10;
  // The flight trails the scrollbar on a critically damped spring with a top speed: a hard
  // flick of the wheel eases the camera up to speed and back down instead of lurching, and
  // a long jump plays as a fast flight rather than a cut. RAIL_SPRING sets how tightly it
  // follows (higher is tighter); RAIL_TOP is the fastest it moves, in story units a second,
  // for a gap up to RAIL_REACH units. Longer gaps raise the limit in proportion, so rewinding
  // the whole flight still takes seconds, not a minute.
  const RAIL_SPRING = 6.5;
  const RAIL_TOP = 3.6;
  const RAIL_REACH = 4;
  let railSpeed = 0;
  let railStarted = false;
  function follow(goal: number, elapsed: number) {
    // Opening the page partway down (a chapter link) starts there instead of flying in.
    if (!railStarted) {
      railStarted = true;
      position.value = goal;
      return;
    }
    // Small fixed steps keep the spring stable on slow frames. A long stall (a hidden tab)
    // is capped so the camera doesn't burn through the whole backlog in one frame.
    let left = Math.min(elapsed, 0.25);
    while (left > 0) {
      const step = Math.min(left, 1 / 120);
      left -= step;
      const gap = goal - position.value;
      const top = RAIL_TOP * Math.max(1, Math.abs(gap) / RAIL_REACH);
      const pull = RAIL_SPRING * RAIL_SPRING * gap - 2 * RAIL_SPRING * railSpeed;
      railSpeed = THREE.MathUtils.clamp(railSpeed + pull * step, -top, top);
      position.value += railSpeed * step;
    }
    if (Math.abs(position.value - goal) < 0.0001 && Math.abs(railSpeed) < 0.001) {
      position.value = goal;
      railSpeed = 0;
    }
  }
  // The camera then chases the pose the route asks for instead of sitting on it. At rest it
  // holds tight; moving fast it loosens, so it rounds the sharp turns of the camera rail
  // instead of whipping through them. The glowing line itself never moves.
  const railEye = new THREE.Vector3();
  const railTurn = new THREE.Quaternion();
  let railReady = false;
  function ease(dt: number) {
    if (!railReady) {
      railEye.copy(camera.position);
      railTurn.copy(camera.quaternion);
      railReady = true;
      return;
    }
    const rate = THREE.MathUtils.lerp(16, 4.5, THREE.MathUtils.smoothstep(Math.abs(railSpeed), 0.4, RAIL_TOP));
    const a = 1 - Math.exp(-rate * dt);
    railEye.lerp(camera.position, a);
    railTurn.slerp(camera.quaternion, a);
    camera.position.copy(railEye);
    camera.quaternion.copy(railTurn);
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
      follow(goal, elapsed);
      renderStory(position.value, elapsed);
    } else {
      position.value = 0;
      railSpeed = 0;
      railReady = false;
    }
    const p = position.value;
    const d = emberDistance(p);
    travel.value = THREE.MathUtils.smoothstep(p, 1.42, 2.05);
    const flight = travel.value;
    offset.lerp(target, 1 - Math.exp(-5.5 * dt));
    const x = offset.x,
      y = offset.y;
    const lastZ = railZ;
    let following = 0;
    if (tour) tour.world.visible = !!renderStory && p > 0.9;
    if (tour && renderStory) {
      following = tour.update(p, d, camera, offset, aperture, vertical);
      ease(dt);
      lift(dt);
    }
    else {
      camera.position.set(1.38 * x, 1.18 * y, 10);
      camera.lookAt(-x * 0.24, -y * 0.24 - vertical, 0);
    }
    const velocity = (Math.abs(lastZ - camera.position.z) + 3 * Math.abs(previous - p)) / Math.max(elapsed, 0.001);
    railZ = camera.position.z;
    speed.value = renderStory ? THREE.MathUtils.damp(speed.value, Math.min(1, velocity / 26), 10, elapsed) : 0;
    // Widen the view in the turns and settle back to the original lens at each print.
    const fov = 53.13 + following * (5 + 11 * speed.value);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (tour && renderStory) applyZoom(dt);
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
    // While the camera holds a photo, that photo stays lit (and the same size) under the notes.
    const next = zoom.photo ?? photoAt(hover.x, hover.y);
    const cursor = next && !zoom.photo ? "pointer" : "";
    if (document.documentElement.style.cursor !== cursor) document.documentElement.style.cursor = cursor;
    lit = next;
  }
  // Hovered photos ease forward: a touch larger, a touch brighter, the frame warming up.
  const restEdge = new THREE.Color(0xff6839);
  const warmEdge = new THREE.Color(0xffc79a);
  function lift(dt: number) {
    for (const photo of tour!.photos) {
      // Seconds since the cursor landed on it, and since it was picked (-1 for neither).
      photo.userData.lock = photo === lit ? Math.max(0, (photo.userData.lock ?? -1) + dt) : -1;
      // The sight: a spring from loose (0) to locked on (1), underdamped so it snaps past and settles.
      // It always moves from wherever it is, so flicking on and off never jumps.
      {
        const step = Math.min(dt, 1 / 30) / 2;
        let x = photo.userData.sight ?? 0,
          v = photo.userData.sightV ?? 0;
        for (let k = 0; k < 2; k++) {
          v += (170 * ((photo === lit ? 1 : 0) - x) - 15 * v) * step;
          x += v * step;
        }
        photo.userData.sight = x;
        photo.userData.sightV = v;
      }
      if ((photo.userData.press ?? -1) >= 0) photo.userData.press += dt;
      const h = (photo.userData.hover = THREE.MathUtils.damp(photo.userData.hover ?? 0, photo === lit ? 1 : 0, 6, dt));
      const press = photo.userData.press ?? -1;
      // Picked: it dips like a pressed button, then pops back up past its size and settles.
      const pop = press < 0 ? 1 : 1 - 0.07 * Math.exp(-press * 6) * Math.cos(press * 14);
      photo.scale.multiplyScalar(pop);
      if (h < 1e-4) continue;
      const eased = h * h * (3 - 2 * h);
      photo.scale.multiplyScalar(1 + 0.05 * eased);
      (photo.material as THREE.MeshBasicMaterial).color.setScalar(1 + 0.14 * eased);
      (photo.userData.edge as THREE.MeshBasicMaterial).color.lerpColors(restEdge, warmEdge, eased);
    }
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
    if (zoom.to) return;
    const photo = photoAt(e.clientX, e.clientY) as THREE.Mesh | null;
    if (!photo) return;
    zoom.photo = photo;
    photo.userData.press = 0;
    zoom.to = 1;
    zoom.sent = false;
    zoom.rect = null;
    // The notes open unseen and answer at once with "flight:frame": where their photo will sit.
    window.dispatchEvent(new CustomEvent("flight:photo", { detail: { ...photo.userData.photo } }));
  }

  // Clicking a photo flies the camera in until the photo fills most of the frame, square on,
  // on a slow-fast-slow curve; then the notes open out of it. Closing them flies back out to
  // wherever the scroll left the camera.
  type Rect = { left: number; top: number; width: number; height: number };
  const zoom = { photo: null as THREE.Mesh | null, t: 0, to: 0, sent: false, rect: null as Rect | null };
  const ZOOM_TIME = 0.95;
  const zoomAt = new THREE.Vector3();
  const zoomFace = new THREE.Vector3();
  const zoomUp = new THREE.Vector3();
  const zoomEye = new THREE.Vector3();
  const zoomSize = new THREE.Vector3();
  const zoomTurn = new THREE.Quaternion();
  const zoomLook = new THREE.Matrix4();
  const toCamera = new THREE.Vector3();
  const zoomSide = new THREE.Vector3();
  const zoomMiddle = new THREE.Vector3();
  const glide = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  function letGo() {
    zoom.to = 0;
  }
  function frameAt(e: Event) {
    zoom.rect = (e as CustomEvent<Rect | null>).detail;
  }
  function landed() {
    if (zoom.sent) return;
    zoom.sent = true;
    window.dispatchEvent(new Event("flight:landed"));
  }
  function applyZoom(dt: number) {
    const photo = zoom.photo;
    if (!photo) return;
    // A photo that scrolls out of the flight mid-zoom lets the camera go; the notes still open.
    if (zoom.to && !shown(photo)) {
      zoom.to = 0;
      landed();
    }
    zoom.t = THREE.MathUtils.clamp(zoom.t + (zoom.to ? dt : -dt) / ZOOM_TIME, 0, 1);
    if (!zoom.to && zoom.t === 0) {
      // Back where it started: the arrows return for the next pick.
      photo.userData.press = -1;
      zoom.photo = null;
      finish.uniforms.still.value = 0;
      return;
    }
    const e = glide(zoom.t);
    photo.updateWorldMatrix(true, false);
    photo.getWorldPosition(zoomAt);
    photo.getWorldQuaternion(zoomTurn);
    photo.getWorldScale(zoomSize);
    zoomFace.set(0, 0, 1).applyQuaternion(zoomTurn);
    if (zoomFace.dot(toCamera.subVectors(camera.position, zoomAt)) < 0) zoomFace.negate();
    zoomUp.set(0, 1, 0).applyQuaternion(zoomTurn);
    zoomSide.crossVectors(zoomUp, zoomFace).normalize();
    const box = photo.geometry.boundingBox ?? (photo.geometry.computeBoundingBox(), photo.geometry.boundingBox!);
    box.getCenter(zoomMiddle);
    photo.localToWorld(zoomMiddle);
    const tall = (box.max.y - box.min.y) * zoomSize.y;
    const wide = (box.max.x - box.min.x) * zoomSize.x;
    const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Square on, at the distance and offset that put the photo exactly over the notes' copy of
    // it. Without a spot from the notes, centred and filling most of the frame.
    const screen = canvas.getBoundingClientRect();
    const rect = zoom.rect;
    const distance = rect
      ? (tall * screen.height) / (2 * slope * rect.height)
      : Math.max(tall / (2 * slope * 0.74), wide / (2 * slope * camera.aspect * 0.74));
    const across = rect ? ((rect.left + rect.width / 2 - screen.left) / screen.width) * 2 - 1 : 0;
    const down = rect ? 1 - ((rect.top + rect.height / 2 - screen.top) / screen.height) * 2 : 0;
    zoomEye
      .copy(zoomMiddle)
      .addScaledVector(zoomFace, distance)
      .addScaledVector(zoomSide, -across * distance * slope * camera.aspect)
      .addScaledVector(zoomUp, -down * distance * slope);
    camera.position.lerp(zoomEye, e);
    zoomLook.lookAt(zoomEye, toCamera.copy(zoomEye).sub(zoomFace), zoomUp);
    camera.quaternion.slerp(zoomTurn.setFromRotationMatrix(zoomLook), e);
    camera.updateMatrixWorld();
    // The glass flattens as it lands, so what is on screen is exactly where the page put its copy.
    finish.uniforms.still.value = e;
    if (zoom.to && zoom.t === 1) landed();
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
    window.addEventListener("flight:release", letGo);
    window.addEventListener("flight:frame", frameAt);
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
    window.removeEventListener("flight:release", letGo);
    window.removeEventListener("flight:frame", frameAt);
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
