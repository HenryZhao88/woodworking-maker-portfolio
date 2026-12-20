import * as THREE from "three";
import { screenVertex } from "./shaders";

// The camera's glass: what makes the flight read as filmed through a lens rather than drawn.
//
// - Autofocus: a 1x1 target holds the focus distance. Each frame it reads the depth around
//   the middle of the frame and eases toward it, so focus pulls rather than snaps.
// - Depth of field: at half size, every pixel gets a blur radius from how far it sits from
//   that focus (negative in front of it, positive behind), then gathers its neighbours along a
//   spiral. Near blur is allowed to spill over sharp things behind it, as it does in a camera.
// - Streak: the bloom smeared sideways, like the flare of an anamorphic lens.
// - Dirt (lensDirt): smudges and specks on the glass, lit only where bright light sits behind them.

const depthHelpers = /* glsl */ `
uniform sampler2D depth;
uniform float near, far;
float distanceAt(vec2 uv){
  float d = texture2D(depth, uv).r;
  return 2.*near*far/(far + near - (d*2. - 1.)*(far - near));
}
`;

const autofocus = /* glsl */ `
varying vec2 vUv;
uniform sampler2D previous;
uniform float ease, reset, fallback, subject, hold;
${depthHelpers}
void main(){
  float last = reset > .5 ? fallback : texture2D(previous, vec2(.5)).r;
  float sum = 0., weight = 0.;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    vec2 o = vec2(float(x), float(y)) * vec2(.03, .04);
    vec2 uv = vec2(.5) + o;
    if (texture2D(depth, uv).r > .99999) continue; // nothing there but sky and light
    // The nearest thing near the middle wins: a subject in front of the grass, not the grass.
    float z = clamp(distanceAt(uv), 1., 30.);
    float w = exp(-dot(o, o) * 90.) / (z * z * z * z);
    sum += z * w;
    weight += w;
  }
  float aim = weight > 0. ? sum / weight : last;
  // In the opening the subject is the ring of rocks, whatever drifts across the middle.
  aim = mix(aim, subject, hold);
  gl_FragColor = vec4(mix(last, aim, ease), 0., 0., 1.);
}
`;

const circles = /* glsl */ `
varying vec2 vUv;
uniform sampler2D frame;
uniform sampler2D focus;
uniform vec2 texel;
uniform float aperture, nearMax, farMax;
${depthHelpers}
void main(){
  // Clipped as the sharp image is, so spread-out light doesn't pile up into a white blob.
  vec3 c = min(texture2D(frame, vUv).rgb, vec3(1.));
  // The nearest of the four full-size depths under this pixel, so edges blur outward.
  float d = min(min(texture2D(depth, vUv + texel*vec2(-.5,-.5)).r, texture2D(depth, vUv + texel*vec2(.5,-.5)).r),
                min(texture2D(depth, vUv + texel*vec2(-.5,.5)).r, texture2D(depth, vUv + texel*vec2(.5,.5)).r));
  float f = texture2D(focus, vec2(.5)).r;
  float z = 2.*near*far/(far + near - (d*2. - 1.)*(far - near));
  // Empty sky keeps its own look: the line, axes and specks already defocus themselves.
  float coc = d > .99999 ? 0. : clamp(aperture * (1. - f / z), -nearMax, farMax);
  gl_FragColor = vec4(c, coc);
}
`;

const gather = /* glsl */ `
varying vec2 vUv;
uniform sampler2D circles;
uniform vec2 texel;
uniform float maxRadius;
void main(){
  vec4 centre = texture2D(circles, vUv);
  float own = abs(centre.a);
  vec3 sum = centre.rgb;
  float count = 1.;
  float cover = 0.;
  float r = 1.;
  float turn = 0.;
  for (int i = 0; i < 80; i++) {
    if (r >= maxRadius) break;
    vec4 s = texture2D(circles, vUv + vec2(cos(turn), sin(turn)) * texel * r);
    float reach = abs(s.a);
    // Something sharp and further back can't bleed onto this pixel; a blurred thing in front can.
    if (s.a > centre.a) reach = min(reach, own * 2.);
    float hit = smoothstep(r - .5, r + .5, reach);
    sum += mix(sum / count, s.rgb, hit);
    count += 1.;
    if (s.a < -.6) cover = max(cover, hit);
    turn += 2.39996323; // the golden angle: an even spiral of taps
    r += 1. / r;
  }
  gl_FragColor = vec4(sum / count, max(smoothstep(.25, 1.4, own), cover));
}
`;

const smear = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
uniform float stride, floor0;
void main(){
  vec3 s = vec3(0.);
  float w = 0.;
  for (int i = -7; i <= 7; i++) {
    float f = float(i);
    float k = exp(-f * f / 18.);
    s += max(texture2D(source, vUv + vec2(f * stride * texel.x, 0.)).rgb - floor0, 0.) * k;
    w += k;
  }
  gl_FragColor = vec4(s / w, 1.);
}
`;

/** Smudges, specks and a few wipe marks on the front element, white on black. */
export function lensDirt(seed = 7) {
  // Its own generator, so drawing the dirt doesn't shift the scene's seeded layout.
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const x = random() * size;
    const y = random() * size;
    const r = 8 + random() ** 2 * 80;
    const a = 0.05 + random() * 0.13;
    const blot = g.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(0, `rgba(255,255,255,${a})`);
    blot.addColorStop(0.6 + random() * 0.25, `rgba(255,255,255,${a * 0.55})`);
    blot.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = blot;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.45;
  for (let i = 0; i < 600; i++) {
    g.fillStyle = `rgba(255,255,255,${0.25 + random() * 0.6})`;
    g.beginPath();
    g.arc(random() * size, random() * size, 0.4 + random() * 1.4, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 0.07;
  g.strokeStyle = "#fff";
  g.lineCap = "round";
  for (let i = 0; i < 10; i++) {
    const x = random() * size;
    const y = random() * size;
    const sweep = 60 + random() * 140;
    const start = random() * Math.PI * 2;
    g.lineWidth = 6 + random() * 20;
    g.beginPath();
    g.arc(x, y, sweep, start, start + 0.6 + random() * 1.4);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function makeLens(
  renderer: THREE.WebGLRenderer,
  frame: THREE.WebGLRenderTarget,
  camera: THREE.PerspectiveCamera,
  bloom: THREE.Texture,

) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const screen = new THREE.Camera();
  const options = {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  } as const;
  const focus = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...options, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  const coc = new THREE.WebGLRenderTarget(1, 1, options);
  const dof = new THREE.WebGLRenderTarget(1, 1, options);
  const streaks = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, options));
  const depth = frame.depthTexture!;

  const shader = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ vertexShader: screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const lens = { near: { value: camera.near }, far: { value: camera.far }, depth: { value: depth } };
  const focusPass = shader(autofocus, {
    ...lens,
    previous: { value: null },
    ease: { value: 0 },
    reset: { value: 1 },
    fallback: { value: 10 },
    subject: { value: 10 },
    hold: { value: 1 },
  });
  const cocPass = shader(circles, {
    ...lens,
    frame: { value: frame.texture },
    focus: { value: null },
    texel: { value: new THREE.Vector2() },
    // In half-size pixels at a 900px-tall view; scaled with the canvas below.
    aperture: { value: 5 },
    nearMax: { value: 11 },
    farMax: { value: 2.4 },
  });
  const gatherPass = shader(gather, {
    circles: { value: coc.texture },
    texel: { value: new THREE.Vector2() },
    maxRadius: { value: 10 },
  });
  const smearPass = shader(smear, {
    source: { value: null },
    texel: { value: new THREE.Vector2() },
    stride: { value: 1 },
    floor0: { value: 0 },
  });

  let flip = 0;
  let unit = 1;

  function pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, screen);
  }

  return {
    dof: dof.texture,
    streak: streaks[0].texture,
    setSize(width: number, height: number) {
      const w = Math.max(1, Math.round(width / 2));
      const h = Math.max(1, Math.round(height / 2));
      coc.setSize(w, h);
      dof.setSize(w, h);
      for (const s of streaks) s.setSize(Math.max(1, Math.round(width / 4)), Math.max(1, Math.round(height / 4)));
      unit = h / 450;
      cocPass.uniforms.texel.value.set(1 / width, 1 / height);
      gatherPass.uniforms.texel.value.set(1 / w, 1 / h);
      gatherPass.uniforms.maxRadius.value = 10 * unit;
    },
    /**
     * `opening` is 1 before the dive and 0 after it: the asteroid field gets the deeper focus falloff
     * and holds focus on `subject`, the distance to the ring of rocks.
     */
    render(dt: number, opening: number, subject: number) {
      lens.near.value = camera.near;
      lens.far.value = camera.far;
      // Pull focus over about a third of a second.
      focusPass.uniforms.previous.value = focus[flip].texture;
      focusPass.uniforms.ease.value = 1 - Math.exp(-dt * 3);
      focusPass.uniforms.subject.value = subject;
      focusPass.uniforms.hold.value = opening;
      pass(focusPass, focus[1 - flip]);
      focusPass.uniforms.reset.value = 0;
      flip = 1 - flip;

      cocPass.uniforms.focus.value = focus[flip].texture;
      // Shallow focus in the asteroid field; past it, gentle enough that the photos stay readable.
      cocPass.uniforms.aperture.value = (2.2 + 3.8 * opening) * unit;
      cocPass.uniforms.nearMax.value = (6 + 5 * opening) * unit;
      cocPass.uniforms.farMax.value = (1.1 + 1.7 * opening) * unit;
      pass(cocPass, coc);
      pass(gatherPass, dof);

      // Three widening sideways smears of the bloom: a short bright core and a long faint tail.
      const [a, b] = streaks;
      const smearTexel = smearPass.uniforms.texel.value as THREE.Vector2;
      smearTexel.set(1 / a.width, 1 / a.height);
      smearPass.uniforms.source.value = bloom;
      smearPass.uniforms.stride.value = 1.5;
      smearPass.uniforms.floor0.value = 0.12;
      pass(smearPass, a);
      smearPass.uniforms.source.value = a.texture;
      smearPass.uniforms.stride.value = 4.5;
      smearPass.uniforms.floor0.value = 0;
      pass(smearPass, b);
      smearPass.uniforms.source.value = b.texture;
      smearPass.uniforms.stride.value = 13;
      pass(smearPass, a);
    },
    /** Snap focus back to the opening's distance (after a resize or a lost context). */
    refocus() {
      focusPass.uniforms.reset.value = 1;
    },
    dispose() {
      for (const t of [...focus, coc, dof, ...streaks]) t.dispose();
      for (const m of [focusPass, cocPass, gatherPass, smearPass]) m.dispose();
      quad.geometry.dispose();
    },
  };
}
