import * as THREE from 'three';
import { StoryScene } from './base.js';
import { PAL, clamp, lerp, smooth, invlerp, ease, makeNoise2D, fbm, rng, catenary } from '../util.js';
import { Path, GlowPoints } from '../fx.js';

const FOG_GLSL_V = `varying float vFogDepth;`;
const FOG_GLSL_F = `uniform float uFogDensity; uniform vec3 uFogColor; varying float vFogDepth;
  vec3 applyFog(vec3 c){ float f = 1.0 - exp(-uFogDensity*uFogDensity*vFogDepth*vFogDepth); return mix(c, uFogColor, clamp(f,0.,1.)); }
  float fogAmt(){ return clamp(1.0 - exp(-uFogDensity*uFogDensity*vFogDepth*vFogDepth),0.,1.); }`;

export class GridScene extends StoryScene {
  constructor(ctx) {
    super(ctx, { mode: 'wire', fov: 42, near: 1, far: 16000 });
    this.key = 'grid';
    this.bloom = { strength: .8, radius: .55, threshold: .85 };
    this.noise = makeNoise2D(41);
    this.fogU = { value: .00042 };
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.v3 = new THREE.Vector3();
  }

  routeDist(x, z) {
    let best = 1e9; for (const p of this.routeSamples) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) best = d; } return Math.sqrt(best);
  }
  height(x, z) {
    const n = this.noise;
    let h = fbm(n, x * .00042, z * .00042, 5) * 260 + Math.abs(fbm(n, x * .0011 + 7, z * .0011, 3)) * 90;
    const corridor = smooth(80, 520, this._rd ?? this.routeDist(x, z));
    h = lerp(fbm(n, x * .0003, z * .0003, 2) * 110, h, corridor);
    return h;
  }

  build() {
    const S = this.scene; const mobile = this.ctx.mobile;
    S.background = PAL.navyDeep.clone(); S.fog = new THREE.FogExp2(PAL.navyDeep.clone(), this.fogU.value);
    // route
    const ctrl = [[0, 0], [160, -620], [-180, -1420], [240, -2280], [80, -3080], [420, -3820]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.routeCurve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
    this.routeSamples = this.routeCurve.getSpacedPoints(400);
    this.buildTerrain(mobile); this.buildSky();
    this.buildTowers(); this.buildYard(); this.buildNetwork(); this.buildLabels(); this.buildCameraRig();
  }

  buildSky() {
    const g = new THREE.SphereGeometry(14000, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uTop: { value: PAL.navyDeep.clone() }, uHorizon: { value: new THREE.Color(0x1a2852) }, uGlow: { value: new THREE.Color(0x3a3a3a) } },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; varying vec3 vP; void main(){ float h = clamp(vP.y,0.,1.); vec3 c = mix(uHorizon, uTop, pow(h,.45)); gl_FragColor = vec4(c,1.); }`,
    });
    this.sky = new THREE.Mesh(g, m); this.scene.add(this.sky);
  }

  buildTerrain(mobile) {
    const SIZE = 13000, SEG = mobile ? 200 : 300;
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2); g.translate(300, 0, -3200);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { this._rd = this.routeDist(p.getX(i), p.getZ(i)); p.setY(i, this.height(p.getX(i), p.getZ(i))); }
    this._rd = undefined;
    this.terrainGeo = g;
    this.scan = { center: { value: new THREE.Vector2(0, 0) }, radius: { value: 0 }, amt: { value: 0 } };
    const m = new THREE.ShaderMaterial({
      uniforms: { uFogDensity: this.fogU, uFogColor: { value: PAL.navyDeep.clone() }, uLine: { value: new THREE.Color(0x8a9ab5) }, uGold: { value: new THREE.Color(0xdaa520) }, uFill: { value: new THREE.Color(0x0a1330) }, uFill2: { value: new THREE.Color(0x14204a) },
        uScanC: this.scan.center, uScanR: this.scan.radius, uScanA: this.scan.amt, uTime: { value: 0 } },
      vertexShader: `${FOG_GLSL_V} varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vec4 mv = viewMatrix*w; vFogDepth = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `${FOG_GLSL_F}
        uniform vec3 uLine, uGold, uFill, uFill2; uniform vec2 uScanC; uniform float uScanR, uScanA, uTime; varying vec3 vW;
        float ln(float c, float w){ float fw = fwidth(c); return (1. - smoothstep(0., fw*w, abs(fract(c-.5)-.5))) * (1. - smoothstep(.25,.6,fw)); }
        void main(){
          vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
          float slope = 1. - abs(n.y);
          vec3 col = mix(uFill, uFill2, smoothstep(.0,.5,slope));
          float rows = ln(vW.z/34., 1.1);
          float cols = ln(vW.x/170., 1.0) * .35;
          float cont = ln(vW.y/22., 1.0) * .45;
          float major = ln(vW.y/110., 1.4);
          float a = rows*.42 + cols*.25 + cont*.3;
          col += uLine * a * .55;
          col += uGold * major * .16;
          // scan ring
          float d = length(vW.xz - uScanC);
          float rq = (d - uScanR)/38.; float ring = exp(-rq*rq) * uScanA;
          float inside = (1. - smoothstep(uScanR - 30., uScanR, d)) * uScanA;
          col += uGold * ring * 1.6 + uGold * inside * (rows*.35 + cont*.4) * .7;
          col = applyFog(col);
          gl_FragColor = vec4(col, 1.);
        }`,
      extensions: { derivatives: true },
    });
    this.terrainMat = m;
    this.scene.add(new THREE.Mesh(g, m));
  }

  terrainAt(x, z) { this._rd = this.routeDist(x, z); const h = this.height(x, z); this._rd = undefined; return h; }

  /* ---- lattice tower as line segments, oriented with arms along local X ---- */
  towerSegments() {
    const s = [];
    const L = (a, b) => s.push(a, b);
    const levels = [0, 7, 13.5, 19.5, 25, 30, 35.5, 41, 46];
    const halfW = (y) => y <= 25 ? lerp(5.2, 1.9, y / 25) : lerp(1.9, 1.15, (y - 25) / 21);
    const corner = (y, i) => { const w = halfW(y); return [[-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w]][i]; };
    for (let k = 0; k < levels.length - 1; k++) {
      const y0 = levels[k], y1 = levels[k + 1];
      for (let i = 0; i < 4; i++) {
        const a0 = corner(y0, i), b0 = corner(y0, (i + 1) % 4), a1 = corner(y1, i), b1 = corner(y1, (i + 1) % 4);
        L(a0, a1); L(a0, b0); L(a0, b1); L(b0, a1);
      }
    }
    for (let i = 0; i < 4; i++) L(corner(46, i), corner(46, (i + 1) % 4));
    // crossarms (double circuit): y, reach
    const arms = [[25, 9.5], [30, 12], [35.5, 9]];
    for (const [y, r] of arms) for (const sgn of [-1, 1]) {
      const w = halfW(y), tip = [sgn * r, y, 0];
      L([sgn * w, y, -w], tip); L([sgn * w, y, w], tip); L([sgn * w, y + 2.6, -w * .8], tip); L([sgn * w, y + 2.6, w * .8], tip);
      L([sgn * w, y, -w], [sgn * w, y + 2.6, -w * .8]); L([sgn * w, y, w], [sgn * w, y + 2.6, w * .8]);
      L(tip, [sgn * r, y - 3.4, 0]); // insulator string
    }
    // earth peak
    L(corner(46, 0), [0, 51, 0]); L(corner(46, 1), [0, 51, 0]); L(corner(46, 2), [0, 51, 0]); L(corner(46, 3), [0, 51, 0]);
    this.attach = [...arms.flatMap(([y, r]) => [[-r, y - 3.4], [r, y - 3.4]]), [0, 51]];
    return s;
  }

  buildTowers() {
    const segs = this.towerSegments(); const SPAN = 135;
    const total = this.routeCurve.getLength(); const n = Math.floor(total / SPAN);
    this.towers = [];
    const pos = []; const m = new THREE.Matrix4(); const v = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const u = i / n; const p = this.routeCurve.getPointAt(u); const t = this.routeCurve.getTangentAt(u);
      const y = this.terrainAt(p.x, p.z); const yaw = Math.atan2(t.x, t.z);
      m.makeRotationY(yaw).setPosition(p.x, y, p.z);
      // local arms along X ⟂ route: rotate so local Z = tangent
      for (const a of segs) { v.set(a[0], a[1], a[2]).applyMatrix4(m); pos.push(v.x, v.y, v.z); }
      this.towers.push({ m: m.clone(), p: new THREE.Vector3(p.x, y, p.z), u });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.towerMat = new THREE.LineBasicMaterial({ color: 0xc8d0e0, transparent: true, opacity: .62, fog: true });
    this.scene.add(new THREE.LineSegments(g, this.towerMat));
    // base pads (small squares on ground)
    const pads = [];
    for (const tw of this.towers) { const c = [[-7, 0, -7], [7, 0, -7], [7, 0, 7], [-7, 0, 7]].map(a => v.set(...a).applyMatrix4(tw.m).clone()); for (let k = 0; k < 4; k++) pads.push(...c[k].toArray(), ...c[(k + 1) % 4].toArray()); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pads, 3));
    this.scene.add(new THREE.LineSegments(pg, new THREE.LineBasicMaterial({ color: 0xdaa520, transparent: true, opacity: .35, fog: true })));

    // conductors with pulse shader
    this.conductors = []; const cPos = [], cS = [], cIdx = []; let vert = 0;
    const totalLen = total;
    this.attach.forEach((at, ci) => {
      const pts = [];
      for (let i = 0; i < this.towers.length - 1; i++) {
        const A = v.set(at[0], at[1], 0).applyMatrix4(this.towers[i].m).clone();
        const B = v.set(at[0], at[1], 0).applyMatrix4(this.towers[i + 1].m).clone();
        const c = catenary(A, B, ci === 6 ? 6 : 10, 14); if (i) c.shift(); pts.push(...c);
      }
      const P = new Path(pts); this.conductors.push(P);
      pts.forEach((p, k) => { cPos.push(p.x, p.y, p.z); cS.push(P.len[k] / P.total); if (k) cIdx.push(vert + k - 1, vert + k); });
      vert += pts.length;
    });
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3)); cg.setAttribute('aS', new THREE.Float32BufferAttribute(cS, 1)); cg.setIndex(cIdx);
    this.condMat = new THREE.ShaderMaterial({
      uniforms: { uHead: { value: 0 }, uTime: { value: 0 }, uFogDensity: this.fogU, uFogColor: { value: PAL.navyDeep.clone() }, uBase: { value: new THREE.Color(0x9a7215) }, uHot: { value: new THREE.Color(0xffc24d) }, uLive: { value: 0 } },
      vertexShader: `${FOG_GLSL_V} attribute float aS; varying float vS; void main(){ vS = aS; vec4 mv = modelViewMatrix*vec4(position,1.); vFogDepth = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `${FOG_GLSL_F} uniform float uHead, uTime, uLive; uniform vec3 uBase, uHot; varying float vS;
        void main(){
          float behind = step(vS, uHead);
          float trail = behind * exp(-(uHead - vS)*28.) ;
          float hq = (vS-uHead)*420.; float head = exp(-hq*hq);
          float energized = behind * .55 + .2;
          float flow = pow(max(0., .5+.5*sin((vS*260. - uTime*3.2))), 12.) * behind * uLive;
          vec3 c = uBase * energized + uHot * (trail*1.6 + head*6. + flow*.9);
          float f = fogAmt();
          gl_FragColor = vec4(mix(c, uFogColor, f), 1.);
        }`,
    });
    this.scene.add(new THREE.LineSegments(cg, this.condMat));
    this.totalLen = totalLen;
    // comet glows at the pulse head
    this.comet = new GlowPoints(7 * 24 + 1, { color: 0xffc24d, intensity: 2.2, size: 2 }); this.scene.add(this.comet.points);
  }

  buildYard() {
    // step-up yard at route start: wire transformers + gantry
    const segs = []; const L = (a, b) => segs.push(...a, ...b);
    const box = (cx, cy, cz, w, h, d) => {
      const c = [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]].map(([x, y, z]) => [cx + x * w / 2, cy + y * h / 2, cz + z * d / 2]);
      [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => L(c[a], c[b]));
    };
    const y0 = this.terrainAt(0, 60);
    for (let i = 0; i < 3; i++) {
      const x = -36 + i * 36; box(x, y0 + 7, 70, 18, 14, 12); box(x, y0 + 17, 66, 6, 4, 4);
      for (let k = 0; k < 3; k++) { L([x - 5 + k * 5, y0 + 14, 74], [x - 5 + k * 5, y0 + 26, 74]); }
      for (let f = 0; f < 6; f++) L([x - 9 - 2, y0 + 2 + f * 2, 64], [x - 9 - 2, y0 + 2 + f * 2, 76]);
    }
    // gantry
    for (const x of [-60, 60]) { L([x, y0, 40], [x, y0 + 34, 40]); L([x - 3, y0, 40], [x, y0 + 34, 40]); L([x + 3, y0, 40], [x, y0 + 34, 40]); }
    L([-60, y0 + 34, 40], [60, y0 + 34, 40]); L([-60, y0 + 30, 40], [60, y0 + 30, 40]);
    for (let x = -60; x < 60; x += 10) { L([x, y0 + 30, 40], [x + 10, y0 + 34, 40]); }
    // fence
    const F = [[-90, 10], [90, 10], [90, 110], [-90, 110]]; for (let i = 0; i < 4; i++) { const a = F[i], b = F[(i + 1) % 4]; L([a[0], y0 + 3, a[1]], [b[0], y0 + 3, b[1]]); L([a[0], y0, a[1]], [b[0], y0, b[1]]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    this.scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe8dfc8, transparent: true, opacity: .75, fog: true })));
    this.yard = new THREE.Vector3(0, y0 + 14, 70);
    this.yardGlow = new GlowPoints(3, { color: 0xffc24d, intensity: 2, size: 10 }); this.scene.add(this.yardGlow.points);
  }

  buildNetwork() {
    const r = rng(77); const end = this.routeCurve.getPointAt(1); this.targetNode = new THREE.Vector3(end.x, this.terrainAt(end.x, end.z), end.z);
    const nodes = [{ p: this.targetNode.clone(), kind: 'target' }];
    const C = new THREE.Vector3(end.x - 300, 0, end.z + 600);
    while (nodes.length < 54) {
      const a = r() * Math.PI * 2, d = 320 + Math.sqrt(r()) * 2900; const x = C.x + Math.cos(a) * d * 1.25, z = C.z + Math.sin(a) * d * .9;
      if (nodes.some(n => Math.hypot(n.p.x - x, n.p.z - z) < 330)) continue;
      nodes.push({ p: new THREE.Vector3(x, this.terrainAt(x, z), z), kind: r() < .17 ? 'headroom' : (r() < .45 ? 'constrained' : 'normal') });
    }
    // ensure some route towers are nodes too
    nodes.push({ p: this.towers[Math.floor(this.towers.length * .55)].p.clone(), kind: 'normal' });
    this.nodes = nodes;
    // edges: connect to 2–3 nearest
    const edges = new Set(); const segs = [], segS = [];
    nodes.forEach((n, i) => {
      const near = nodes.map((m, j) => [j, n.p.distanceTo(m.p)]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 2 + (i % 2));
      for (const [j] of near) {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`; if (edges.has(key)) continue; edges.add(key);
        const A = n.p.clone(), B = nodes[j].p.clone(); const steps = 24;
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps, t1 = (k + 1) / steps;
          const a = A.clone().lerp(B, t0), b = A.clone().lerp(B, t1);
          a.y = this.terrainAt(a.x, a.z) + 28; b.y = this.terrainAt(b.x, b.z) + 28;
          segs.push(a.x, a.y, a.z, b.x, b.y, b.z); segS.push(t0, t1);
        }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(segS, 1));
    this.netMat = new THREE.ShaderMaterial({
      uniforms: { uFogDensity: this.fogU, uFogColor: { value: PAL.navyDeep.clone() }, uTime: { value: 0 }, uAmt: { value: 0 }, uC: { value: new THREE.Color(0x8a9ab5) }, uG: { value: new THREE.Color(0xdaa520) }, uScanC: this.scan.center, uScanR: this.scan.radius },
      vertexShader: `${FOG_GLSL_V} attribute float aS; varying float vS; varying vec3 vW; void main(){ vS = aS; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vec4 mv = viewMatrix*w; vFogDepth = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `${FOG_GLSL_F} uniform float uTime, uAmt, uScanR; uniform vec2 uScanC; uniform vec3 uC, uG; varying float vS; varying vec3 vW;
        void main(){ float rev = 1. - smoothstep(uScanR - 200., uScanR, length(vW.xz - uScanC));
          float flow = pow(max(0., .5+.5*sin(vS*40. - uTime*2.)), 18.);
          vec3 c = uC*.55 + uG*flow*.9;
          c = mix(c, uFogColor, fogAmt()*.6);
          gl_FragColor = vec4(c * uAmt * rev, 1.); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.scene.add(new THREE.LineSegments(g, this.netMat));
    // node glyphs
    const ns = []; const nsCol = []; const gold = new THREE.Color(0xdaa520), slate = new THREE.Color(0x8a9ab5), cream = new THREE.Color(0xf5f0e8);
    const sq = (p, s, col) => { const c = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, z]) => [p.x + x, p.y + 28, p.z + z]); for (let k = 0; k < 4; k++) { ns.push(...c[k], ...c[(k + 1) % 4]); nsCol.push(...col.toArray(), ...col.toArray()); } ns.push(p.x, p.y, p.z, p.x, p.y + 28, p.z); nsCol.push(...col.toArray(), ...col.toArray()); };
    for (const n of nodes) {
      const col = n.kind === 'target' || n.kind === 'headroom' ? gold : n.kind === 'constrained' ? slate.clone().multiplyScalar(.6) : cream.clone().multiplyScalar(.7);
      sq(n.p, n.kind === 'target' ? 26 : 16, col);
      if (n.kind === 'constrained') { ns.push(n.p.x - 12, n.p.y + 28, n.p.z - 12, n.p.x + 12, n.p.y + 28, n.p.z + 12, n.p.x + 12, n.p.y + 28, n.p.z - 12, n.p.x - 12, n.p.y + 28, n.p.z + 12); for (let k = 0; k < 4; k++) nsCol.push(...col.toArray()); }
    }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(ns, 3)); ng.setAttribute('color', new THREE.Float32BufferAttribute(nsCol, 3));
    this.nodeMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, fog: true, depthWrite: false });
    this.scene.add(new THREE.LineSegments(ng, this.nodeMat));
    // headroom rings (expanding)
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(.96, 1, 96); ringGeo.rotateX(-Math.PI / 2);
    for (const n of nodes) if (n.kind !== 'normal' && n.kind !== 'constrained') for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8b84b).multiplyScalar(n.kind === 'target' ? 2.2 : 1.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      m.position.copy(n.p).add(new THREE.Vector3(0, 30, 0)); this.scene.add(m); this.rings.push({ m, k, n });
    }
    const discMat = (k) => new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(0xdaa520).multiplyScalar(k) } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float uA; uniform vec3 uC; varying vec2 vUv; void main(){ float d = length(vUv-.5)*2.; float a = pow(max(0.,1.-d),2.2)*uA; gl_FragColor = vec4(uC*a, a); }` });
    this.discs = [];
    for (const n of nodes) if (n.kind === 'target' || n.kind === 'headroom') {
      const s = n.kind === 'target' ? 900 : 520; const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2), discMat(n.kind === 'target' ? .9 : .55));
      m.position.copy(n.p).add(new THREE.Vector3(0, 32, 0)); m.renderOrder = 5; this.scene.add(m); this.discs.push({ m, n });
    }
  }

  buildLabels() {
    const L = this.ctx.labels, k = this.key;
    this.mileLabel = L.add(k, { pos: (v) => v.copy(this.headPos).add(new THREE.Vector3(0, 18, 0)), title: 'Mile 000', range: [.2, .46], side: 'left', cls: 'flat' });
    L.add(k, { pos: this.targetNode.clone().add(new THREE.Vector3(0, 30, 0)), title: 'Node 07', sub: '18.4 MW headroom', range: [.6, .95], side: 'right', cls: 'big' });
    const pick = (kind, i) => this.nodes.filter(n => n.kind === kind)[i];
    const tags = [['headroom', 0, '+11.2 MW', 'Headroom'], ['constrained', 0, 'Constrained', 'Study > 3 yrs'], ['headroom', 2, '+6.5 MW', 'Headroom'], ['constrained', 3, 'Constrained', 'Coincident peak']];
    tags.forEach(([kind, i, t, s], j) => { const n = pick(kind, i); if (n) L.add(k, { pos: n.p.clone().add(new THREE.Vector3(0, 30, 0)), title: t, sub: s, range: [.64 + j * .015, .92], side: j % 2 ? 'left' : 'right', cls: 'flat' }); });
  }

  buildCameraRig() {
    this.headPos = new THREE.Vector3(); this.tmpL = new THREE.Vector3(); this.tmpP = new THREE.Vector3();
    const T = this.targetNode;
    this.yardPose = { p: new THREE.Vector3(150, this.yard.y + 70, 260), l: this.yard.clone().add(new THREE.Vector3(0, -2, -20)) };
    this.mapPose = { p: new THREE.Vector3(T.x - 900, T.y + 2600, T.z + 2600), l: new THREE.Vector3(T.x - 380, T.y, T.z + 520) };
    this.divePose = { p: new THREE.Vector3(T.x + 6, T.y + 320, T.z + 110), l: T.clone().add(new THREE.Vector3(0, 0, 0)) };
    // smoothed flight-altitude profile along the route (terrain under the line and under the camera offset)
    const N = 600, raw = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = this.routeCurve.getPointAt(u), tg = this.routeCurve.getTangentAt(u);
      const ox = p.x + tg.z * 78, oz = p.z - tg.x * 78;
      raw[i] = Math.max(this.terrainAt(p.x, p.z) + 30, this.terrainAt(ox, oz));
    }
    this.fly = new Float32Array(N + 1); const W = 45;
    for (let i = 0; i <= N; i++) { let a = 0, c = 0, mx = -1e9; for (let j = Math.max(0, i - W); j <= Math.min(N, i + W); j++) { const w = 1 - Math.abs(j - i) / (W + 1); a += raw[j] * w; c += w; if (Math.abs(j - i) < 12) mx = Math.max(mx, raw[j]); } this.fly[i] = Math.max(a / c, mx - 6); }
    this.flyY = (u) => { const f = Math.min(1, Math.max(0, u)) * N, i = Math.floor(f), k = Math.min(N, i + 1); return this.fly[i] + (this.fly[k] - this.fly[i]) * (f - i); };
  }

  conductorMid(s, out) { // centre of the circuit at route fraction s
    this.conductors[2].at(s, this.v2); this.conductors[3].at(s, this.v3); return out.addVectors(this.v2, this.v3).multiplyScalar(.5);
  }

  update(t, dt, time) {
    const cam = this.camera;
    // near-constant cruise along the line, easing only at the very start and end
    const hl = invlerp(.07, .5, t); const head = lerp(hl, ease.inOut(hl), .3) * .985 + smooth(.5, .62, t) * .015;
    this.condMat.uniforms.uHead.value = head; this.condMat.uniforms.uTime.value = time; this.condMat.uniforms.uLive.value = smooth(.45, .6, t);
    this.conductorMid(head, this.headPos);
    const miles = Math.round(head * 142); if (miles !== this._miles) { this._miles = miles; this.mileLabel.setTitle(`Mile ${String(miles).padStart(3, '0')}`); }
    this.miles = head * 142;

    // camera: yard → chase → map → dive
    const chaseW = smooth(.04, .13, t), mapW = smooth(.47, .6, t), diveW = smooth(.88, 1, t);
    // level flight beside the line: follows a smoothed altitude profile, never the sag of the wires
    const lag = .032, lead = .03;
    const sb = Math.max(0, head - lag), sa = Math.min(1, head + lead);
    const back = this.routeCurve.getPointAt(sb, this.tmpP), tan = this.routeCurve.getTangentAt(sb).setY(0).normalize();
    const side = new THREE.Vector3(tan.z, 0, -tan.x);
    const chaseP = back.clone().addScaledVector(side, 78); chaseP.y = this.flyY(sb) + 58;
    const ah = this.routeCurve.getPointAt(sa, this.tmpL); const chaseL = new THREE.Vector3(ah.x, this.flyY(sa) + 22, ah.z);
    const P = this.yardPose.p.clone().lerp(chaseP, ease.inOut(chaseW)).lerp(this.mapPose.p, ease.inOut(mapW)).lerp(this.divePose.p, ease.in(diveW));
    const Lk = this.yardPose.l.clone().lerp(chaseL, ease.inOut(chaseW)).lerp(this.mapPose.l, ease.inOut(mapW)).lerp(this.divePose.l, ease.inOut(diveW));
    cam.position.copy(P); this.target.copy(Lk); cam.lookAt(Lk);
    this.setFov(lerp(lerp(42, 48, chaseW * (1 - mapW)), 38, mapW));
    this.parallax(this.target, .015);
    this.fogU.value = lerp(lerp(.00062, .00046, chaseW), .00016, mapW); this.scene.fog.density = this.fogU.value;
    this.sky.position.copy(cam.position);

    // comet
    const C = this.comet; let k = 0; const glowA = smooth(.05, .1, t) * (1 - smooth(.56, .64, t));
    for (let c = 0; c < 7; c++) for (let i = 0; i < 24; i++, k++) {
      const s = Math.max(0, head - i * .00045); this.conductors[c].at(s, this.v); C.set(k, this.v, i === 0 ? 2.6 : 1.7 - i * .05, glowA * Math.pow(1 - i / 24, 1.5) * (c === 6 ? .3 : .75));
    }
    C.set(k, this.headPos, 30, glowA * .14); C.commit(); C.setScale(this.h * this.ctx.dpr, cam.fov);
    // yard glow
    const yg = smooth(0, .06, t) * (1 - smooth(.12, .2, t));
    for (let i = 0; i < 3; i++) this.yardGlow.set(i, this.v.set(-36 + i * 36, this.yard.y + 6, 70), 12 + Math.sin(time * 4 + i) * 2, yg * .7);
    this.yardGlow.commit(); this.yardGlow.setScale(this.h * this.ctx.dpr, cam.fov);

    // network reveal
    const reveal = smooth(.5, .64, t);
    this.scan.center.value.set(this.targetNode.x, this.targetNode.z); this.scan.radius.value = lerp(0, 4600, ease.out(smooth(.54, .8, t))); this.scan.amt.value = reveal * (1 - smooth(.9, 1, t) * .5);
    this.netMat.uniforms.uAmt.value = reveal; this.netMat.uniforms.uTime.value = time;
    this.nodeMat.opacity = reveal;
    for (const r of this.rings) {
      const ph = ((time * .35 + r.k / 3) % 1); const base = r.n.kind === 'target' ? 260 : 150;
      r.m.scale.setScalar(20 + ph * base); r.m.material.opacity = reveal * (1 - ph) * (r.n.kind === 'target' ? 1 : .7);
    }
    for (const d of this.discs) d.m.material.uniforms.uA.value = reveal * (d.n.kind === 'target' ? .55 + .2 * Math.sin(time * 2) : .35);
    this.terrainMat.uniforms.uTime.value = time;
    if (!this.noFrame) this.setFrame(lerp(lerp(0, -.14, smooth(.1, .2, t)), .12, smooth(.48, .56, t)) * (1 - diveW), .1);
  }
}
