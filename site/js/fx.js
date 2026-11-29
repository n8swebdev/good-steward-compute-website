import * as THREE from 'three';
import { glowTexture, makeNoise2D } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const NOISE_GLSL = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm3(vec3 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*snoise(p); p*=2.03; a*=.5; } return s; }
`;

/** Arc-length parametrised polyline. */
export class Path {
  constructor(points) {
    this.pts = points.map(p => p.clone());
    this.len = [0];
    for (let i = 1; i < this.pts.length; i++) this.len.push(this.len[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.total = this.len[this.len.length - 1] || 1;
  }
  /** Bake to uniform arc-length tables (pos xyz + planar normal xz) for fast lookups. */
  bake(n = 2048) {
    const P = new Float32Array((n + 1) * 3), N = new Float32Array((n + 1) * 2), v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      this.at(i / n, v); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
      this.at(Math.min(1, i / n + 1 / n), w); if (i === n) { this.at(1 - 1 / n, w); w.sub(v).negate().add(v); }
      const tx = w.x - v.x, tz = w.z - v.z, l = Math.hypot(tx, tz) || 1; N[i * 2] = tz / l; N[i * 2 + 1] = -tx / l;
    }
    this.bP = P; this.bN = N; this.bn = n; return this;
  }
  at(s, out = new THREE.Vector3()) {
    s = Math.min(1, Math.max(0, s)) * this.total;
    let lo = 0, hi = this.len.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.len[mid] < s) lo = mid; else hi = mid; }
    const seg = this.len[hi] - this.len[lo] || 1;
    return out.lerpVectors(this.pts[lo], this.pts[hi], (s - this.len[lo]) / seg);
  }
}

/** Additive glow sprites with per-point size/alpha/color; positions written from JS. */
export class GlowPoints {
  constructor(count, { color = 0xffc54a, intensity = 3, size = 1, sizeAttenuation = true, normal = false } = {}) {
    this.count = count;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(count * 3); this.size = new Float32Array(count).fill(size); this.alpha = new Float32Array(count).fill(0);
    this.col = new Float32Array(count * 3); const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) c.toArray(this.col, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: glowTexture() }, uIntensity: { value: intensity }, uScale: { value: 400 }, uAtten: { value: sizeAttenuation ? 1 : 0 }, uMax: { value: normal ? 16 : 110 } },
      vertexShader: /* glsl */`
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        uniform float uScale; uniform float uAtten; uniform float uMax; varying float vA; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv;
          float s = aSize * mix(1., uScale/max(.001,-mv.z), uAtten); gl_PointSize = min(s, uMax * (uScale/600.)); vA = aAlpha; vC = aColor; }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform float uIntensity; varying float vA; varying vec3 vC;
        void main(){ float a = texture2D(map, gl_PointCoord).r * vA; if(a<.003) discard;
          ${normal ? 'float core = smoothstep(.55,1.,texture2D(map, gl_PointCoord).r); gl_FragColor = vec4(mix(vC*uIntensity, vec3(1.,.97,.85)*1.6, core*.6), min(1., a*1.6));' : 'gl_FragColor = vec4(vC*uIntensity*a, a);'} }`,
      transparent: true, depthWrite: false, blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.geo = g;
  }
  set(i, v, size, alpha) { this.pos[i * 3] = v.x; this.pos[i * 3 + 1] = v.y; this.pos[i * 3 + 2] = v.z; if (size !== undefined) this.size[i] = size; if (alpha !== undefined) this.alpha[i] = alpha; }
  setColor(i, c) { c.toArray(this.col, i * 3); }
  commit(colors = false) {
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true; this.geo.attributes.aAlpha.needsUpdate = true;
    if (colors) this.geo.attributes.aColor.needsUpdate = true;
  }
  setScale(h, fov) { this.mat.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)); }
}

/** White-clay standard material, optionally with topographic contour lines. */
export function clayMaterial({ color = 0xefede8, roughness = .86, metalness = 0, contours = false, contourColor = 0x0f193c, interval = 4, side = THREE.FrontSide, clipping = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  if (clipping) { m.clippingPlanes = clipping; m.clipShadows = true; }
  if (contours) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uContour = { value: new THREE.Color(contourColor) };
      sh.uniforms.uInterval = { value: interval };
      sh.uniforms.uContourAlpha = { value: 1 };
      m.userData.shader = sh;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform vec3 uContour; uniform float uInterval; uniform float uContourAlpha;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          float hy = vWPos.y / uInterval; float fw = fwidth(hy);
          float ln = 1. - smoothstep(0., fw*1.2, abs(fract(hy - .5) - .5));
          float hy5 = vWPos.y / (uInterval*5.); float fw5 = fwidth(hy5);
          float ln5 = 1. - smoothstep(0., fw5*1.6, abs(fract(hy5 - .5) - .5));
          float fade = 1. - smoothstep(0.35, 1.0, fw*1.8);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uContour, (ln*.16 + ln5*.32) * fade * uContourAlpha);`);
    };
  }
  return m;
}

/** Thin navy technical outline on a mesh (focus mode). */
const _outlineMats = new Map();
export function outline(mesh, { color = 0x0f193c, opacity = .2, angle = 32, clipping = null } = {}) {
  const key = `${color}|${opacity}`; let mat = !clipping && _outlineMats.get(key);
  if (!mat) { mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }); if (clipping) mat.clippingPlanes = clipping; else _outlineMats.set(key, mat); }
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), mat);
  e.raycast = () => {}; mesh.add(e); return e;
}

/** Studio "infinite cyc" for focus-mode scenes: ground disc that fades into the background. */
export function makeCyc(color = 0xf3f1ec, radius = 400) {
  const g = new THREE.CircleGeometry(radius, 64); g.rotateX(-Math.PI / 2);
  const m = new THREE.ShadowMaterial({ opacity: .16, color: 0x0f193c });
  const shadow = new THREE.Mesh(g, m); shadow.receiveShadow = true; shadow.position.y = 0.002;
  return shadow;
}

/** Expanding ground rings: the "node with headroom" motif from the grid map, reused in later scenes. */
export class PulseRings {
  constructor({ center, maxR = 40, minR = 2, count = 3, color = 0xc48a14, width = .012, additive = false, speed = .32, opacity = .9, staticR = 0 }) {
    this.group = new THREE.Group(); this.group.position.copy(center);
    this.rings = []; this.maxR = maxR; this.minR = minR; this.speed = speed; this.op = opacity;
    const geo = new THREE.RingGeometry(1 - width, 1, 128); geo.rotateX(-Math.PI / 2);
    const mk = () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < count; i++) { const m = new THREE.Mesh(geo, mk()); m.renderOrder = 4; this.group.add(m); this.rings.push({ m, k: i / count }); }
    if (staticR) {
      const g2 = new THREE.RingGeometry(1 - width * .6, 1, 160); g2.rotateX(-Math.PI / 2);
      this.base = new THREE.Mesh(g2, mk()); this.base.scale.setScalar(staticR); this.base.renderOrder = 4; this.group.add(this.base);
    }
  }
  update(time, amount) {
    for (const r of this.rings) {
      const ph = (time * this.speed + r.k) % 1; const e = 1 - Math.pow(1 - ph, 2);
      r.m.scale.setScalar(this.minR + e * (this.maxR - this.minR)); r.m.material.opacity = amount * this.op * (1 - ph) * Math.min(1, ph * 6);
      r.m.visible = amount > .005;
    }
    if (this.base) { this.base.material.opacity = amount * this.op * .8; this.base.visible = amount > .005; }
  }
}

/** Short comet trails along paths (for pulses that need direction, not dots). */
export function trailPoints(count, trail, opts) { return new GlowPoints(count * trail, opts); }

/** Tileable value-noise texture (R channel), for cheap animated noise in fragment shaders. */
export function noiseTexture(size = 256, seed = 5) {
  const noise = makeNoise2D(seed); const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * Math.PI * 2, v = y / size * Math.PI * 2; let h = 0, a = .5, f = 1;
    for (let o = 0; o < 4; o++) { h += a * noise(Math.cos(u) * f * 1.2 + o * 7.1, Math.sin(u) * f * 1.2 + Math.cos(v) * f * 1.2 + Math.sin(v) * f * .9); a *= .5; f *= 2; }
    const c = Math.max(0, Math.min(255, (h * .5 + .5) * 255)); const i = (y * size + x) * 4; data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Merge static meshes / line segments that share a material into single draw calls. */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const dyn = (o) => { for (let p = o; p; p = p.parent) if (p.userData.dynamic) return true; return false; };
  const groups = new Map(), victims = [];
  root.traverse((o) => {
    if (dyn(o) || o.isInstancedMesh || o.isPoints) return;
    const isLine = o.isLineSegments, isMesh = o.isMesh && !o.material.transparent;
    if (!isLine && !isMesh) return;
    if (o.type !== 'Mesh' && o.type !== 'LineSegments') return;
    const key = `${o.material.uuid}|${isLine ? 'L' : 'M'}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && !(k === 'normal' && !isLine)) g.deleteAttribute(k);
    if (!isLine && !g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(o.matrixWorld);
    if (!groups.has(key)) groups.set(key, { mat: o.material, isLine, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    groups.get(key).geos.push(g); victims.push(o);
  });
  for (const o of victims) { o.parent?.remove(o); }
  let n = 0;
  for (const { mat, isLine, cast, recv, geos } of groups.values()) {
    const merged = mergeGeometries(geos, false); if (!merged) continue;
    const obj = isLine ? new THREE.LineSegments(merged, mat) : new THREE.Mesh(merged, mat);
    obj.castShadow = cast; obj.receiveShadow = recv; root.add(obj); n++;
  }
  return { before: victims.length, after: n };
}
