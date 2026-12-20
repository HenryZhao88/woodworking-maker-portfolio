import * as THREE from "three";
import { screenVertex } from "./shaders";

// Light brighter than white spills into a soft glow. The bright part of the
// frame is taken at half size, blurred down a chain of smaller targets and
// added back up, so the halo is wide but still tight around thin lines.
const prefilter = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
uniform float threshold;
void main(){
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){
    vec2 o=vec2(i==1||i==3?1.:-1.,i>1?1.:-1.)*texel;
    c+=min(texture2D(source,vUv+o).rgb,vec3(24.));
  }
  c*=.25;
  float peak=max(c.r,max(c.g,c.b));
  float knee=clamp(peak-threshold+.5,0.,1.);
  float over=max(peak-threshold,knee*knee*.5);
  gl_FragColor=vec4(c*over/max(peak,1e-4),1.);
}
`;

const down = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
void main(){
  vec3 c=texture2D(source,vUv).rgb*4.;
  c+=texture2D(source,vUv+vec2(-1.,-1.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(1.,-1.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(-1.,1.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(1.,1.)*texel).rgb;
  gl_FragColor=vec4(c/8.,1.);
}
`;

const up = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
void main(){
  vec3 c=vec3(0.);
  c+=texture2D(source,vUv+vec2(-2.,0.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(2.,0.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(0.,-2.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(0.,2.)*texel).rgb;
  c+=texture2D(source,vUv+vec2(-1.,-1.)*texel).rgb*2.;
  c+=texture2D(source,vUv+vec2(1.,-1.)*texel).rgb*2.;
  c+=texture2D(source,vUv+vec2(-1.,1.)*texel).rgb*2.;
  c+=texture2D(source,vUv+vec2(1.,1.)*texel).rgb*2.;
  gl_FragColor=vec4(c/12.,1.);
}
`;

export function makeBloom(renderer: THREE.WebGLRenderer, type: THREE.TextureDataType, levels = 5) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const camera = new THREE.Camera();
  const targets = Array.from(
    { length: levels },
    () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, generateMipmaps: false }),
  );
  const material = (fragmentShader: string, extra: Record<string, THREE.IUniform> = {}) =>
    new THREE.ShaderMaterial({
      vertexShader: screenVertex,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: { source: { value: null }, texel: { value: new THREE.Vector2() }, ...extra },
    });
  const bright = material(prefilter, { threshold: { value: 1.6 } });
  const shrink = material(down);
  const grow = material(up);
  grow.blending = THREE.AdditiveBlending;
  grow.transparent = true;

  function pass(shader: THREE.ShaderMaterial, source: THREE.Texture, target: THREE.WebGLRenderTarget) {
    const image = source.image as { width: number; height: number };
    shader.uniforms.source.value = source;
    shader.uniforms.texel.value.set(1 / image.width, 1 / image.height);
    quad.material = shader;
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
  }

  return {
    texture: targets[0].texture,
    setSize(width: number, height: number) {
      targets.forEach((target, i) => {
        const scale = 2 ** (i + 1);
        target.setSize(Math.max(1, Math.round(width / scale)), Math.max(1, Math.round(height / scale)));
      });
    },
    render(source: THREE.Texture) {
      const clear = renderer.autoClear;
      pass(bright, source, targets[0]);
      for (let i = 1; i < levels; i++) pass(shrink, targets[i - 1].texture, targets[i]);
      // Upsampling adds each blurred level onto the larger one above it.
      renderer.autoClear = false;
      for (let i = levels - 1; i > 0; i--) pass(grow, targets[i].texture, targets[i - 1]);
      renderer.autoClear = clear;
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const shader of [bright, shrink, grow]) shader.dispose();
      quad.geometry.dispose();
    },
  };
}
