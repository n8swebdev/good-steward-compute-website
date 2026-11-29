import * as THREE from 'three';
import { NOISE_GLSL } from '../fx.js';

/**
 * "Inside the current": a short interstitial between the substation and the field.
 * One full-screen shader (no geometry, no shadows), so the heavy worlds never have to render together.
 * Streaks of light rush toward a vanishing point; it warms from gold to white-hot as it nears the reveal.
 */
export class TunnelScene {
  constructor(ctx) {
    this.ctx = ctx; this.key = 'tunnel'; this.mode = 'real';
    this.bloom = { strength: .7, radius: .6, threshold: .95 };
    this.grade = { vignette: .35, ca: 0, exposure: 1 };
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uT: { value: 0 }, uAspect: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `${NOISE_GLSL}
        uniform float uTime, uT, uAspect; varying vec2 vUv;
        void main(){
          vec2 q = (vUv - .5) * vec2(uAspect, 1.);
          float r = length(q), a = atan(q.y, q.x);
          float z = .22 / max(r, .02);                         // depth along the conductor
          float speed = 2.6 + uT * 5.;
          float la = (a / 6.2832 + .5) * 180.;
          float lanes = floor(la), lf = fract(la);
          float lane = fract(sin(lanes * 91.7) * 4375.5);
          float thin = 1. - smoothstep(.0, .22 + lane * .18, abs(lf - .5));          // fine filaments, not blocks
          float run = fract(z * .7 + lane * 7.3 - uTime * speed * (.6 + lane * .8));
          float streak = smoothstep(.0, .55, run) * (1. - smoothstep(.75, 1., run)) * thin;
          streak *= smoothstep(.04, .28, r) * step(.45, lane);
          float haze = fbm3(vec3(q * 3., uTime * .4 - z * .2)) * .5 + .5;
          vec3 gold = vec3(1., .66, .2), hot = vec3(1.2, 1.02, .82);
          vec3 c = mix(vec3(.22,.13,.03), gold * .7, haze * .6);
          c += mix(gold, hot, uT) * streak * (1.4 + uT * 1.5);
          c += hot * (.35 + uT * 1.4) * exp(-r * (6. - uT * 3.5));   // the light ahead
          c = mix(c, hot * 1.15, smoothstep(.75, 1., uT) * .85);      // white-hot just before the field opens
          gl_FragColor = vec4(c, 1.);
        }`,
      depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); quad.frustumCulled = false; this.scene.add(quad);
  }
  build() {}
  resize(w, h) { this.mat.uniforms.uAspect.value = w / h; }
  update(t, dt, time) { this.mat.uniforms.uTime.value = time; this.mat.uniforms.uT.value = t; }
}
