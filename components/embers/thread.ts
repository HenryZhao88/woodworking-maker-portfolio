import * as THREE from "three";
import { distanceAt, length, strand } from "./route";

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

// Irregular broken rings, like the end grain in the spoon. Each is set in the
// normal plane of the strand so the path threads the center of every opening.
function growthRings() {
  const vertices: number[] = [],
    indices: number[] = [];
  const start = distanceAt(24),
    end = distanceAt(31);
  const center = new THREE.Vector3(),
    normal = new THREE.Vector3();
  const across = new THREE.Vector3(),
    up = new THREE.Vector3(),
    point = new THREE.Vector3();
  for (let ring = 0; ring < 30; ring++) {
    const d = THREE.MathUtils.lerp(start, end, ring / 29);
    strand.getPointAt(d / length, center);
    strand.getTangentAt(d / length, normal);
    across.set(0, 1, 0).cross(normal).normalize();
    up.crossVectors(normal, across);
    const phase = ring * 0.31;
    const radius = 3.25 + 0.66 * Math.cos(phase);
    for (let i = 0; i <= 160; i++) {
      const a = (i * Math.PI) / 80 + phase;
      const r = radius + 0.19 * Math.sin(a * 3 + phase) + 0.044 * Math.sin(a * 11 + phase);
      const base = vertices.length / 5;
      for (const side of [-1, 1]) {
        const edge = r + side * 0.138;
        point
          .copy(center)
          .addScaledVector(across, edge * Math.cos(a))
          .addScaledVector(up, edge * Math.sin(a));
        vertices.push(point.x, point.y, point.z, d, side);
      }
      if (i < 160 && i % 80 < 64) indices.push(base, base + 1, base + 2, base + 1, base + 2, base + 3);
    }
  }
  const buffer = new THREE.InterleavedBuffer(new Float32Array(vertices), 5);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute("meters", new THREE.InterleavedBufferAttribute(buffer, 1, 3));
  geometry.setAttribute("edge", new THREE.InterleavedBufferAttribute(buffer, 1, 4));
  geometry.setIndex(indices);
  return geometry;
}

type Cursor = Record<"cursorOrigin" | "cursorDir" | "cursorHover" | "cursorEnergy", THREE.IUniform>;

export function thread(time: THREE.IUniform<number>, cursor: Cursor) {
  const line = new THREE.Group();
  const head = { value: distanceAt(-2) };
  const uniforms = { head, time, crest: { value: distanceAt(0) }, width: { value: 1 } };
  const rings = new THREE.Mesh(
    growthRings(),
    new THREE.ShaderMaterial({
      ...additive,
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
      uniform float head;
      attribute float meters,edge;
      varying float offset;
      varying float energy;
      void main(){
        vec4 point=modelViewMatrix*vec4(position,1.);
        offset=edge;
        energy=(.24+.85*exp(-abs(meters-head)*.27))*(1.-smoothstep(14.,35.,-point.z));
        gl_Position=projectionMatrix*point;
      }`,
      fragmentShader: `
      varying float energy;
      varying float offset;
      void main(){
        float band=1.-smoothstep(.07,.14+.45*fwidth(offset),abs(offset));
        float spread=exp(-abs(offset)*4.);
        gl_FragColor=vec4(vec3(1.,.3,.13)*band+vec3(1.,.06,.02)*spread,energy);
      }`,
    }),
  );
  line.add(rings);
  // One thin emissive filament, brighter than white so the bloom pass gives it
  // its glow. The geometry has a unit radius: subtracting the normal recovers
  // the centerline, so the width can be set per vertex in the shader.
  const pixel = { value: 0.001 };
  const tube = new THREE.TubeGeometry(strand, 2400, 1, 16);
  // The direction of the strand at every vertex, so shading can measure the
  // angle across the tube even when it is seen end-on.
  const along = new Float32Array(tube.attributes.position.count * 3);
  tube.tangents.forEach((tangent, i) => {
    for (let j = 0; j <= 16; j++) tangent.toArray(along, (i * 17 + j) * 3);
  });
  tube.setAttribute("along", new THREE.BufferAttribute(along, 3));
  const filament = new THREE.Mesh(
    tube,
    new THREE.ShaderMaterial({
      ...additive,
      uniforms: { ...uniforms, ...cursor, pixel, total: { value: length } },
      vertexShader: `
      uniform float total,crest,width,pixel,time,cursorHover,cursorEnergy;
      uniform vec3 cursorOrigin,cursorDir;
      attribute vec3 along;
      varying vec3 face,view,axis;
      varying float meters,defocus,spread;
      void main(){
        meters=uv.x*total;
        vec3 center=position-normal;
        // The cursor nudges the line aside; moving fast makes it ring like a
        // plucked string.
        vec3 reach=center-cursorOrigin;
        float depth=max(dot(reach,cursorDir),0.);
        vec3 aside=reach-cursorDir*depth;
        float gap=length(aside);
        float pull=exp(-gap*gap/(.35+depth*.012))*cursorHover;
        float ring=sin(time*34.-meters*1.7)*cursorEnergy;
        center+=aside/max(gap,1e-4)*pull*(.06+.26*cursorEnergy+ring*.1);
        float distance=length((modelViewMatrix*vec4(center,1.)).xyz);
        float thin=(1.-smoothstep(crest-1.,crest+4.,meters))*(1.-width);
        // Never thinner than about a pixel and a half, so it stays crisp far away.
        float sharp=max(.024*(1.-thin),distance*pixel*.75);
        // Out of focus when it passes close to the lens: wider and softer,
        // with the same light spread over the larger disc.
        defocus=smoothstep(4.6,.9,distance);
        // Capped against the distance so the lens never ends up inside the tube.
        float radius=sharp+defocus*min(.3,distance*.16);
        spread=sharp/radius;
        vec4 point=modelViewMatrix*vec4(center+normal*radius,1.);
        view=-point.xyz;
        face=normalMatrix*normal;
        axis=normalMatrix*along;
        gl_Position=projectionMatrix*point;
      }`,
      fragmentShader: `
      uniform float head,time,crest;
      varying vec3 face,view,axis;
      varying float meters,defocus,spread;
      void main(){
        float delta=meters-head;
        vec3 tangent=normalize(axis);
        vec3 across=view-tangent*dot(view,tangent);
        float facing=abs(dot(normalize(face),normalize(across)));
        float fade=smoothstep(.45,1.5,length(view))*(1.-smoothstep(24.,40.,view.z));
        // Only the light reaching around the bend is attenuated. The near
        // segment is the same illuminated geometry before and after the dive.
        float reach=5.65+max(head-crest+2.,0.)*2.5;
        fade*=1.-smoothstep(reach-1.25,reach+.25,delta);
        // The opening strand trails off below the reticle.
        fade*=smoothstep(0.,8.,meters);
        // Every few seconds a packet of light runs the length of the line:
        // a sharp leading edge, a longer tail and a faint wake behind it.
        float lap=fract((meters-time*9.)/48.)*48.-24.;
        float packet=lap>0.?exp(-lap*2.5):exp(lap*.5)+.15*exp(lap*.08);
        float ripple=pow(.5+.5*sin(meters*1.7-time*9.),10.)*.3;
        // Interpolated normals never quite reach zero at the outline, so the
        // defocused profile is cut off a little inside it.
        float core=pow(clamp((facing-.22*defocus)/(1.-.22*defocus),0.,1.),mix(1.6,2.6,defocus));
        float energy=mix(1.,max(spread*2.2,.07),defocus);
        // In focus it is a solid filament; defocused its edges fade to nothing.
        float body=mix(.45+1.3*core,2.*core,defocus);
        vec3 color=vec3(1.,.03,.02)*3.2*body*(1.+packet*2.6+ripple);
        color+=vec3(1.,.5,.42)*core*(packet*1.2+defocus*.3);
        gl_FragColor=vec4(color*energy,fade);
      }`,
    }),
  );
  line.add(filament);
  return {
    line,
    update(p: number, d: number, camera: THREE.PerspectiveCamera, height: number) {
      head.value = d;
      pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, height);
      uniforms.width.value = 0.49 + 0.51 * THREE.MathUtils.smoothstep(p, 1.5, 2.04);
      rings.visible = p > 17.35 && p < 21.95;
    },
    dispose() {
      line.traverse((mesh) => {
        if (mesh instanceof THREE.Mesh) {
          mesh.material.dispose();
          mesh.geometry.dispose();
        }
      });
    },
  };
}
