import { NOISE } from "@/components/gl/shaders/noise";

export const screenVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

// Keep the engraved axes in world space. Their apparent angle and separation
// from the strand come from the same perspective camera as the orbiting rocks.
export const axisVertex = /* glsl */ `
varying vec2 vUv;
varying float depth;
void main(){
  vUv = uv;
  vec4 point = modelViewMatrix * vec4(position,1.);
  depth = -point.z;
  gl_Position = projectionMatrix * point;
}
`;
export const axisLight = /* glsl */ `
varying vec2 vUv;
varying float depth;
uniform float time;

vec3 filament(vec2 p, float seed) {
  float across = abs(p.y);
  float along = abs(p.x);
  float px = fwidth(p.y);
  float core = 1. - smoothstep(.001, .0019 + px, across);
  float lengthFade = 1. - smoothstep(.304, .393, along);
  float jitter = .92 + .08 * sin(40. * p.x - 3. * time + seed);
  float notch = abs(fract(p.x * 12. + .5) - .5) / 12.;
  float ticks = exp(-notch * 465.) * (1. - smoothstep(.008, .027, across));
  float cut = smoothstep(.001,.0035, abs(fract(p.x*7.1 + sin(time*.28)*.012+.5)-.5) / 7.1);
  vec3 beam = vec3(1.,.44,.3)*core*cut + vec3(1.,.13,.05)*exp(-across*183.);
  beam += vec3(.44,.03,.012) * exp(-across*42.);
  beam += vec3(1.,.27,.13) * ticks;
  // Packets of light running outward from the center, out of step on each arm.
  float arm = seed + step(0., p.x) * .43;
  float run = fract(along * 2.6 - time * .42 + arm * 3.1);
  float pulse = exp(-pow((run - .5) * 9., 2.)) * smoothstep(.02, .08, along);
  pulse *= .55 + .45 * sin(time * .9 + arm * 11.);
  beam += (vec3(1.,.72,.62) * (1. - smoothstep(.002, .0045 + px, across)) * 1.8
    + vec3(1.,.2,.08) * exp(-across * 110.) * 1.6
    + vec3(.92,.06,.02) * exp(-across * 32.) * .8) * pulse;
  return beam * lengthFade * jitter + vec3(.66,.03,.01)*exp(-across*133. - along*2.1)*(1.-smoothstep(.4,.5,along));
}

void main(){
  vec2 p = vUv-.5;
  vec3 axes = filament(p,.06) + filament(p.yx,.77);
  axes += vec3(.72,.14,.05) * exp(-abs(p.x)*56. - abs(p.y)*56.);
  // Keep the engraved look below white; only part of the excess returns as
  // red light for the bloom, so the reticle glows without washing out.
  vec3 over = max(axes - 1., 0.);
  axes = min(axes, 1.) + vec3(1.,.1,.05) * min(over.r + over.g, 2.5) * .45;
  gl_FragColor=vec4(axes,smoothstep(.22,1.65,depth));
}
`;

export const light = /* glsl */ `
varying vec2 vUv;
uniform vec2 focus;
uniform vec2 span;
uniform float time;
uniform float travel;
uniform float stage;
${NOISE}

void main() {
  vec2 p = (vUv - focus) * span;
  float plunge = smoothstep(.75,2.15,stage);
  p /= 1.+plunge*2.;
  float r = length(p);
  float smoke = fbm(p*4. + vec2(time*.018, -time*.014));
  vec3 c = mix(vec3(.039,.013,.022),vec3(.089,.081,.119),1.-smoothstep(-.54,.33,p.y));
  c += vec3(.101,.018,.015) * smoke;
  c += vec3(.53,.048,.009)*exp(-r*r*10.)*(.46+smoke);
  c += vec3(.76,.27,.10)*exp(-r*14.);
  // A faint nebula out toward the edges, teal and dried-blood red, so the dark has depth.
  vec2 q = p*1.6 + vec2(time*.004, time*.002);
  float cloud = fbm(q*1.3 + vec2(fbm(q+1.7), fbm(q+9.2))*1.7);
  float neb = smoothstep(.36,.74,cloud);
  vec3 tone = mix(vec3(.05,.2,.24), vec3(.2,.035,.045), smoothstep(.4,.62,fbm(q*.8+4.4)));
  c += tone*neb*neb*smoothstep(.2,.85,r)*1.3;
  vec2 sky=(vUv-focus)*span;
  float forest=smoothstep(1.88,2.75,stage)*(1.-smoothstep(4.6,5.5,stage));
  float dawn=smoothstep(18.,21.9,stage);
  float rush=smoothstep(17.8,19.,stage)*(1.-smoothstep(20.,21.4,stage));
  float horizon=abs(sky.y+.1-.08*sin(stage*.74));
  float haze=fbm(sky*vec2(2.,5.)+vec2(time*.023,stage*.17));
  vec3 fog=mix(vec3(.73,.045,.015),vec3(.045,.63,.29),forest);
  fog=mix(fog,vec3(.38,.39,.54),dawn);
  vec3 atmosphere=vec3(.04,.024,.05)+fog*(.17+haze)*exp(-horizon*5.);
  atmosphere+=vec3(1.,.26,.075)*exp(-horizon*28.-abs(sky.x)*4.)*(.3+dawn)*(1.-forest);
  vec2 ember=sky-vec2(.27*sin(stage*.65),-.08);
  atmosphere+=vec3(1.,.12,.02)*(.27+haze)*exp(-length(ember)*5.)*(1.-forest)*(1.-dawn);
  float radius=length(sky);
  float angle=atan(sky.y,sky.x);
  float rays=sin(angle*124.+sin(angle*273.)*2.+cos(angle*58.)*3.);
  atmosphere*=1.-rush*.58;
  atmosphere+=rush*vec3(1.,.16,.035)*(.35*exp(-radius*6.)+pow(abs(rays),21.)*.26*radius);
  float passage=smoothstep(1.33,1.75,stage)*(1.-smoothstep(1.92,2.48,stage));
  gl_FragColor = vec4(mix(c,atmosphere,travel)*(1.-.84*passage),1.);
}
`;

export const fragmentVertex = /* glsl */ `
varying vec3 surface;
varying vec3 world;
varying vec3 face;
void main() {
  surface = position;
  mat4 transform = modelMatrix;
  #ifdef USE_INSTANCING
    transform *= instanceMatrix;
  #endif
  world = (transform * vec4(position, 1.)).xyz;
  face = mat3(transform) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
}
`;

export const charcoal = /* glsl */ `
varying vec3 surface;
varying vec3 world;
varying vec3 face;
uniform sampler2D grit;
uniform float travel;
uniform vec3 cursorOrigin;
uniform vec3 cursorDir;
uniform float cursorHover;
uniform float cursorEnergy;

// Texture locked to the object across all the rounded and chipped edges.
vec3 pits(vec3 p) {
  vec2 uv = vec2(p.x + .61*p.z, p.y + .74*p.z);
  vec3 coarse = texture2D(grit, uv*.104).rgb - .5;
  vec3 fine = texture2D(grit, uv*.34).rgb - .5;
  vec3 fibers = texture2D(grit, uv*vec2(.097,.45)+coarse.xy*.009).rgb - .5;
  return coarse*.63 + fine*.67 + fibers*.31;
}

void main() {
  vec3 rough = pits(surface);
  vec3 n = normalize(normalize(face) + rough*.83);
  vec3 toEye = normalize(cameraPosition - world);
  vec3 toLight = normalize(vec3(0.,0.,-.66) - world);
  float incidence = max(0., dot(toLight,n));
  float edge = pow(1.-max(0., dot(toEye, n)),3.);
  float sky = max(dot(n, normalize(vec3(-.28,1.,.18))),0.);
  float dust = .88 + rough.z*.65;
  vec3 color = vec3(.064,.041,.058) + vec3(.25,.245,.287)*sky*sky;
  color += vec3(.095,.076,.11) * edge;
  float red = incidence * (1.05 - .204 * length(world)) + .22 * pow(incidence, 4.);
  color += vec3(1.,.111,.048) * max(0.,red) * (1.+edge*.6);
  color += vec3(.082,.008,.006)*pow(max(0.,dot(toLight,normalize(face))),.4);
  // Rock near the cursor warms up, brighter while the mouse is moving.
  vec3 reach = world-cursorOrigin;
  vec3 aside = reach-cursorDir*max(dot(reach,cursorDir),0.);
  color += vec3(1.,.2,.08)*exp(-dot(aside,aside)/.9)*(.18+cursorEnergy*1.1)*cursorHover;
  gl_FragColor = vec4(color*dust*(1.-travel*.77),1.);
}
`;

// Two kinds of particle share one buffer. Specks are crisp chips of grit that
// live in the opening, swirl around the light and dodge the cursor; the camera
// flies through them and leaves them behind. Motes are soft out-of-focus
// flecks that travel with the camera through every scene.
export const dustVertex = /* glsl */ `
attribute float seed;
uniform float time;
uniform float scale;
uniform float travel;
uniform vec3 cursorOrigin;
uniform vec3 cursorDir;
uniform float cursorAmt;
varying vec3 tint;
varying float blur;
varying float mote;
void main() {
  vec3 p = position;
  mote = step(.88, fract(seed*37.));
  float phase = seed*276. + time*.24;
  p.xy += vec2(sin(phase+p.z)*.18, cos(phase)*.15);
  p.y += mod(time*(.064-.03*mote) + fract(seed*73.)*16., 16.) - 8.;
  float edge = 1.-smoothstep(5.,8.,abs(p.y));
  // The specks swirl around the light, the inner ones fastest, in step with
  // the small rocks.
  float swirl = (1.-mote)*time*(.06+.62/(1.+length(p.xy)*.42))*(.8+.4*fract(seed*19.));
  p.xy = mat2(cos(swirl),sin(swirl),-sin(swirl),cos(swirl))*p.xy;
  float back=max(0.,10.-cameraPosition.z)*mote;
  p.z=mod(p.z+7.+back,13.)-7.-back;
  // Pushed aside around the cursor's ray, and back again once it passes.
  vec3 rel = p-cursorOrigin;
  vec3 aside = rel-cursorDir*dot(rel,cursorDir);
  float gap = length(aside);
  p += aside/max(gap,.001)*exp(-gap*gap*2.4)*.5*cursorAmt*(1.-mote);
  float brightness = .56+.27*sin(phase*3.)+.17*cos(phase*6.);
  float heat = exp(-length(p.xy)*.28);
  tint = mix(vec3(.72,.69,.86),vec3(1.1,.47,.22),heat+sin(seed*68.)*.36)*brightness;
  tint *= (1.-.14*travel) * edge;
  vec4 view = modelViewMatrix * vec4(p,1.);
  blur = mix(1.-smoothstep(3.5,8.,-view.z), 1., mote);
  float size = mix(2.3+7.3*seed*seed+blur*7., 16.+26.*fract(seed*53.), mote);
  gl_PointSize = clamp(size * (1.+travel*.38) * scale * 9./-view.z, 1., 72.);
  gl_Position = projectionMatrix * view;
}
`;

export const dustFragment = /* glsl */ `
varying vec3 tint;
varying float blur;
varying float mote;
void main(){
  vec2 d = gl_PointCoord-.5;
  if(mote>.5){
    // A defocused disc, a touch brighter toward its rim like a lens bokeh.
    float r = length(d);
    float disc = (1.-smoothstep(.4,.5,r))*(.6+.4*smoothstep(.15,.45,r));
    gl_FragColor = vec4(tint*vec3(.9,.95,1.),disc*.16);
    return;
  }
  d.y += d.x*.49;
  d.y *= 1.44;
  float a = 1.-smoothstep(.04,.49,length(d));
  gl_FragColor = vec4(tint,a*(1.-.94*blur));
}
`;

export const develop = /* glsl */ `
varying vec2 vUv;
uniform sampler2D frame;
uniform sampler2D bloom;
uniform sampler2D ripples;
uniform sampler2D dirt;
#ifdef LENS_FX
uniform sampler2D dof;
uniform sampler2D streak;
#endif
uniform vec2 span;
uniform vec2 pointer;
uniform vec2 drag;
uniform float speed;
uniform float time;
uniform float travel;
// 1 while the camera holds a photo for the notes: the glass goes flat and true, so the photo on
// screen lines up with the page's copy of it to the pixel.
uniform float still;
${NOISE}

void main() {
  float opening = 1.-travel;
  vec2 p = (vUv-.5)*span;
  float r2 = dot(p,p);
  // A wide lens bulges a little toward the edges. Scaled so the corners stay put.
  vec2 corner = .5*span;
  float c2 = dot(corner,corner);
  vec2 bent = mix(p*(1.+.055*r2+.033*r2*r2)/(1.+.055*c2+.033*c2*c2), p, still);
  // The air between the lens and the scene is never quite still.
  vec2 shimmer = vec2(vnoise(p*2.1+vec2(time*.11,0.)), vnoise(p*2.1+vec2(19.1,7.3-time*.09)))-.5;
  shimmer += .4*(vec2(vnoise(p*8.5+vec2(0.,time*.55)), vnoise(p*8.5+vec2(5.,2.+time*.5)))-.5);
  bent += shimmer*.003*(1.-still);
  vec2 d = (vUv - pointer)*span;
  float lens = exp(-dot(d,d)*170.)*(1.-still);
  vec2 wake = (texture2D(ripples,vUv).rg * 255. - 128.) / 127. * (1.-still);
  vec2 uv = bent/span + .5 - (wake*.044 + (d*.32 + drag*.56)*lens) / span;
  // Red and blue part a little at the centre and a lot at the edges.
  vec2 split = (bent*(.001 + .0075*r2) + wake*.002/span)*(1.-still);
  // The frame holds light past white. Clip it here as the display would, and
  // let the excess come back through the bloom.
  vec3 c = min(texture2D(frame, uv).rgb, 1.);
  c.r = min(texture2D(frame, uv+split).r, 1.);
  c.b = min(texture2D(frame, uv-split).b, 1.);
#ifdef LENS_FX
  // Out of focus: the half-size blurred frame, mixed in by how far each pixel is from focus.
  vec4 soft = texture2D(dof, uv);
  vec3 blurred = min(vec3(texture2D(dof, uv+split).r, soft.g, texture2D(dof, uv-split).b), 1.);
  c = mix(c, blurred, soft.a);
#endif
  if(speed>.025){
    vec3 streak=vec3(0.);
    for(int i=1;i<=14;i++){
      vec3 pixel=min(textureLod(frame,uv-(uv-.5)*speed*.019*float(i),0.).rgb,1.);
      streak+=pixel*pixel;
    }
    c=mix(c,sqrt(streak/14.),.87*sqrt(speed));
  }
  vec3 glow=min(textureLod(frame,uv,3.).rgb,1.)+min(textureLod(frame,uv,5.).rgb,1.);
  c+=vec3(1.,.48,.22)*max(glow.r-glow.g*1.38,0.)*.42*travel;
  vec3 halo=texture2D(bloom,uv).rgb;
  c+=halo*.8;
#ifdef LENS_FX
  // The anamorphic flare: bright light smeared sideways, red.
  c+=texture2D(streak,uv).rgb*vec3(1.,.27,.2)*(.55+.35*opening);
#endif
  // Smudges on the glass, seen only where bright light sits behind them.
  float dust = texture2D(dirt, vUv*vec2(span.x/span.y,1.)*.85).r;
  c+=halo*dust*(2.4+1.8*opening);
  // Highlights roll off instead of clipping, more gently once the photos arrive.
  float knee = mix(.78,.9,travel);
  vec3 over = max(c-knee,0.);
  c = min(c,knee) + (1.-knee)*(1.-exp(-over/(1.-knee)));
  // Blacks lifted a touch toward blue, like film.
  c += vec3(.004,.009,.017)*(1.-c)*(1.-.6*travel);
  vec3 speck = fract(vec3(gl_FragCoord.xyx + floor(time*24.)) * vec3(.1031,.103,.0973));
  speck += dot(speck,speck.yzx+33.33);
  float grain = fract((speck.x + speck.y)*speck.z);
  float vignette = 1. - .65*smoothstep(.27, .79, length(p));
  c *= vignette;
  // Grain sits mostly in the shadows, as it does on film.
  float luma = dot(c, vec3(.2126,.7152,.0722));
  c += (grain-.5)*.068*(.45+.55*(1.-luma))*(1.-.46*travel);
  gl_FragColor=vec4(c,1.);
}
`;
