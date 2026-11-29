import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_GLSL } from './fx.js';

const quadVS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/**
 * Shared post pipeline: scene(s) → HDR targets → transition/sanitize → bloom → grade + tone map → screen.
 * The sanitize step guarantees no NaN/Inf ever reaches bloom (one bad pixel would otherwise smear into black blocks).
 */
export class Post {
  constructor(renderer, { samples = 4 } = {}) {
    this.r = renderer;
    const rtOpts = { type: THREE.HalfFloatType, samples, colorSpace: THREE.LinearSRGBColorSpace };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtMix = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    // transitions dissolve, blur and flash, so both worlds render at reduced resolution (no MSAA) while they overlap
    const lo = { type: THREE.HalfFloatType, samples: 0, colorSpace: THREE.LinearSRGBColorSpace };
    this.rtAlo = new THREE.WebGLRenderTarget(1, 1, lo); this.rtBlo = new THREE.WebGLRenderTarget(1, 1, lo); this.loScale = .6;
    // scenes can opt into a lighter target (e.g. the soft, hazy field): ~80% resolution, 2× MSAA
    this.rtMid = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: Math.min(samples, 2), colorSpace: THREE.LinearSRGBColorSpace }); this.midScale = .8;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .4, .5, 1);
    this.mixMat = new THREE.ShaderMaterial({
      uniforms: { tA: { value: null }, tB: { value: null }, uSingle: { value: 1 }, uMix: { value: 0 }, uType: { value: 0 }, uCenter: { value: new THREE.Vector2(.5, .5) }, uAspect: { value: 1 }, uTime: { value: 0 }, uEdge: { value: new THREE.Color(0xffc24d).multiplyScalar(1.8) } },
      vertexShader: quadVS,
      fragmentShader: `${NOISE_GLSL}
        uniform sampler2D tA, tB; uniform float uSingle, uMix, uAspect, uTime; uniform int uType; uniform vec2 uCenter; uniform vec3 uEdge; varying vec2 vUv;
        vec3 safe(vec3 c){ if (any(isnan(c)) || any(isinf(c))) return vec3(0.); return clamp(c, vec3(0.), vec3(48.)); }
        vec3 zoomS(sampler2D t, vec2 uv, vec2 c, float amt){ vec3 acc = vec3(0.); for(int i=0;i<6;i++){ float k = float(i)/5.; acc += safe(texture2D(t, c + (uv-c)*(1.-amt*k)).rgb); } return acc/6.; }
        void main(){
          if (uSingle > .5) { gl_FragColor = vec4(safe(texture2D(tA, vUv).rgb), 1.); return; }
          float m = clamp(uMix, 0., 1.);
          vec3 a = zoomS(tA, vUv, uCenter, m*m*.2);
          vec3 b = zoomS(tB, vUv, uCenter, -(1.-m)*(1.-m)*.14);
          vec3 col; float w = max(0., sin(m*3.14159));
          if (uType == 0) {
            col = mix(a, b, smoothstep(.42,.58,m)); col = mix(col, vec3(1.03,1.02,1.0), pow(w,1.5)*.97);
          } else if (uType == 1) {
            vec2 d = (vUv - uCenter)*vec2(uAspect,1.);
            float f = length(d)*.85 + (fbm3(vec3(vUv*3.4, uTime*.05))*.5+.5)*.42;
            float th = m*1.9 - .25;
            float k = smoothstep(th - .012, th + .012, f);
            col = mix(b, a, k);
            float e0 = (f - th)/.028, e1 = (f - th + .05)/.06; float e = exp(-e0*e0) + .35*exp(-e1*e1);
            col += uEdge * e * 2.2 * step(.002, m) * step(m, .998);
          } else if (uType == 3) {
            // energy bloom: the pulse's gold fills the frame, then the next world opens from its centre
            vec3 gold = vec3(1.18,.86,.42);
            float r = length((vUv - uCenter)*vec2(uAspect,1.));
            col = mix(a, gold, smoothstep(0., .42, m));
            float th = smoothstep(.38, 1., m) * 1.5;
            float n = fbm3(vec3(vUv*2.6, uTime*.05))*.12;
            float rev = 1. - smoothstep(th - .22, th, r + n);
            col = mix(col, b, rev);
            float ed = (r + n - th)/.07; col += gold * .55 * exp(-ed*ed) * step(.38, m) * (1. - smoothstep(.85, 1., m));
          } else {
            float n = fbm3(vec3(vUv*2.2, uTime*.04))*.5+.5;
            col = mix(a, b, smoothstep(.36,.64, m + (n-.5)*.4));
            col = mix(col, vec3(1.1,1.04,.95), pow(w,1.25)*.94);
          }
          gl_FragColor = vec4(safe(col), 1.);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.finalMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uVig: { value: .2 }, uCA: { value: 0 } },
      vertexShader: quadVS,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uCA; varying vec2 vUv;
        void main(){
          vec2 d = vUv - .5; vec3 c;
          if (uCA > .0001) { vec2 o = d*uCA; c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b); }
          else c = texture2D(tDiffuse, vUv).rgb;
          if (any(isnan(c))) c = vec3(0.);
          float v = smoothstep(.95, .25, length(d*vec2(1., .9))); c *= mix(1., v, uVig);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - .5)/255.;
        }`,
      depthTest: false, depthWrite: false,
    });
    this.mixQuad = new FullScreenQuad(this.mixMat); this.finalQuad = new FullScreenQuad(this.finalMat);
  }
  setSize(w, h, aspect) {
    this.rtA.setSize(w, h); this.rtB.setSize(w, h); this.rtMix.setSize(w, h); this.bloom.setSize(w, h);
    const lw = Math.max(2, Math.floor(w * this.loScale)), lh = Math.max(2, Math.floor(h * this.loScale)); this.rtAlo.setSize(lw, lh); this.rtBlo.setSize(lw, lh); this.rtMid.setSize(Math.max(2, Math.floor(w * this.midScale)), Math.max(2, Math.floor(h * this.midScale)));
    this.mixMat.uniforms.uAspect.value = aspect;
  }
  /** Draw a scene once off-screen so the driver finishes any lazy setup before the scene is actually needed. */
  preroll(s) { const r = this.r; r.setRenderTarget(this.rtBlo); s.beforeRender?.(r); r.render(s.scene, s.camera); r.shadowMap.autoUpdate = true; r.setRenderTarget(null); }
  /** a/b: {scene, camera}; tr: {type, c} when transitioning; m: 0..1 */
  render({ a, b = null, tr = null, m = 0, time = 0, dt = 0, bloom, vignette = .2, ca = 0, exposure = 1 }) {
    const r = this.r, u = this.mixMat.uniforms;
    const ta = b ? this.rtAlo : (a.renderScale === 'mid' ? this.rtMid : this.rtA);
    r.setRenderTarget(ta); a.beforeRender?.(r); r.render(a.scene, a.camera); r.shadowMap.autoUpdate = true;
    u.tA.value = ta.texture; u.uSingle.value = b ? 0 : 1;
    if (b) {
      r.setRenderTarget(this.rtBlo); b.beforeRender?.(r); r.render(b.scene, b.camera); r.shadowMap.autoUpdate = true;
      u.tB.value = this.rtBlo.texture; u.uMix.value = m; u.uType.value = tr.type; u.uCenter.value.set(...tr.c); u.uTime.value = time;
    }
    r.setRenderTarget(this.rtMix); this.mixQuad.render(r);
    const B = this.bloom; B.strength = bloom.strength; B.radius = bloom.radius; B.threshold = bloom.threshold;
    if (B.strength > .01) B.render(r, null, this.rtMix, dt, false);
    const f = this.finalMat.uniforms; f.uVig.value = vignette; f.uCA.value = ca; f.tDiffuse.value = this.rtMix.texture;
    r.toneMappingExposure = exposure;
    r.setRenderTarget(null); this.finalQuad.render(r);
  }
}
