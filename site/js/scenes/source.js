import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { StoryScene } from './base.js';
import { PAL, clamp, lerp, smooth, invlerp, ease, makeNoise2D, fbm, rng, cameraPath } from '../util.js';
import { clayMaterial, Path, outline } from '../fx.js';

const MICRO = 0.0016;          // world size of one "molecule unit"
const WL = 0;                  // reservoir water level
const BASE = -112;             // underside of the model block

function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function waterNormalTexture(size = 256, seed = 3) {
  const noise = makeNoise2D(seed); const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size; let h = 0, a = 1, f = 4;
    for (let o = 0; o < 4; o++) { // tileable via torus mapping
      const ax = Math.cos(u * Math.PI * 2) * f / 6.283, ay = Math.sin(u * Math.PI * 2) * f / 6.283, bx = Math.cos(v * Math.PI * 2) * f / 6.283, by = Math.sin(v * Math.PI * 2) * f / 6.283;
      h += a * noise(ax + bx * 1.7 + 11 * o, ay + by * 1.7 - 7 * o); a *= .5; f *= 2;
    }
    H[y * size + x] = h;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const hx = H[y * size + (x + 1) % size] - H[y * size + (x - 1 + size) % size];
    const hy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
    const n = new THREE.Vector3(-hx * 2.2, -hy * 2.2, 1).normalize(); const i = (y * size + x) * 4;
    img.data[i] = (n.x * .5 + .5) * 255; img.data[i + 1] = (n.y * .5 + .5) * 255; img.data[i + 2] = (n.z * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class SourceScene extends StoryScene {
  constructor(ctx) {
    super(ctx, { mode: 'focus', fov: 34, near: .0005, far: 3000 });
    this.key = 'source';
    this.bloom = { strength: .2, radius: .45, threshold: 1.5 };
    this.noise = makeNoise2D(11);
    this.tmp = new THREE.Vector3();
  }

  /* ------------------------------------------------------------ terrain model */
  bedAt(z) {
    const up = -18 + Math.max(0, -z - 60) * .12;
    const down = -56 - Math.max(0, z - 60) * .02;
    return lerp(up, down, smooth(30, 54, z));
  }
  riverSample() {
    const up = [[-58, -420], [-14, -340], [36, -262], [10, -180], [-30, -105], [-10, -35], [-2, 40]];
    const down = [[4, 96], [28, 168], [8, 248], [-22, 326], [-6, 420]];
    const pts = [...up, ...down].map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.riverCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const N = 1400; this.rs = []; for (let i = 0; i <= N; i++) this.rs.push(this.riverCurve.getPoint(i / N));
  }
  riverDist(x, z) {
    const rs = this.rs; let lo = 0, hi = rs.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rs[m].z < z) lo = m; else hi = m; }
    let best = 1e9; const a = Math.max(0, lo - 90), b = Math.min(rs.length - 1, lo + 90);
    for (let i = a; i <= b; i++) { const dx = rs[i].x - x, dz = rs[i].z - z; const d = dx * dx + dz * dz; if (d < best) best = d; }
    return Math.sqrt(best);
  }
  height(x, z) {
    const n = this.noise; const d = this.riverDist(x, z); const bed = this.bedAt(z);
    const gorge = smooth(-10, 34, z) * (1 - smooth(90, 170, z));
    const w0 = lerp(9, 6, gorge), w1 = lerp(100, 46, gorge);
    const plateau = 46 + fbm(n, x * .006 + 3, z * .006, 5) * 30 + fbm(n, x * .0025, z * .0025 - 9, 3) * 22;
    const s = Math.pow(smooth(w0, w1, d), .85);
    let h = bed + (plateau - bed) * s;
    h += fbm(n, x * .035, z * .035, 3) * 2.2 * smooth(w0, w0 + 14, d);
    return h;
  }
  buildTerrain() {
    const W = 620, D = 840, SX = this.ctx.mobile ? 150 : 230, SZ = this.ctx.mobile ? 200 : 312;
    const g = new THREE.PlaneGeometry(W, D, SX, SZ); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    // skirts → reads as a physical study model on a plinth
    const skirts = [];
    const edge = (pts) => {
      const pos = []; const idx = [];
      pts.forEach(([x, z], i) => { pos.push(x, this.height(x, z), z, x, BASE, z); if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
      const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); e.setIndex(idx); e.computeVertexNormals(); return e;
    };
    const line = (x0, z0, x1, z1, n) => Array.from({ length: n + 1 }, (_, i) => [lerp(x0, x1, i / n), lerp(z0, z1, i / n)]);
    skirts.push(edge(line(-W / 2, D / 2, W / 2, D / 2, SX)), edge(line(W / 2, -D / 2, -W / 2, -D / 2, SX)), edge(line(W / 2, D / 2, W / 2, -D / 2, SZ)), edge(line(-W / 2, -D / 2, -W / 2, D / 2, SZ)));
    const skirtGeo = mergeGeometries(skirts.map(s => s.toNonIndexed()));
    skirtGeo.computeVertexNormals();
    this.terrainMat = clayMaterial({ color: 0xf0eee9, contours: true, interval: 3.5, side: THREE.DoubleSide });
    const terrain = new THREE.Mesh(g, this.terrainMat); terrain.receiveShadow = true; terrain.castShadow = true;
    const sk = new THREE.Mesh(skirtGeo, clayMaterial({ color: 0xe6e3dc, side: THREE.DoubleSide })); sk.receiveShadow = true;
    this.scene.add(terrain, sk);
    // plinth shadow catcher
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: .12, color: 0x0f193c }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = BASE; sh.receiveShadow = true; this.scene.add(sh);
  }

  /* ------------------------------------------------------------ dam + powerhouse */
  buildDam() {
    const clay = clayMaterial({ color: 0xf6f4f0, roughness: .7 }); clay.flatShading = true;
    const R = 70, th = Math.asin(50 / R);
    const prof = [[R, -66], [R, 5.5], [R - 6.5, 5.5], [R - 6.5, -4], [R - 19, -66], [R, -66]].map(([r, y]) => new THREE.Vector2(r, y));
    const dam = new THREE.Mesh(new THREE.LatheGeometry(prof, 96, Math.PI - th, th * 2), clay);
    dam.position.set(0, 0, 40 + R); dam.castShadow = dam.receiveShadow = true; outline(dam, { angle: 25, opacity: .16 });
    const par = new THREE.Mesh(new THREE.LatheGeometry([[R + .2, 5.5], [R + .2, 6.9], [R - .5, 6.9], [R - .5, 5.5]].map(([r, y]) => new THREE.Vector2(r, y)), 96, Math.PI - th, th * 2), clay);
    par.position.copy(dam.position); par.castShadow = true;
    this.scene.add(dam, par);
    this.damFace = (x) => 40 + R - Math.sqrt(R * R - x * x);
    // spillway piers
    const pierG = new THREE.BoxGeometry(1.4, 5, 8);
    for (let i = -3; i <= 3; i++) {
      const x = i * 3.6, z = this.damFace(x) + 3.2; const m = new THREE.Mesh(pierG, clay);
      m.position.set(x, 8, z); m.rotation.y = -Math.asin(x / R); m.castShadow = true; this.scene.add(m);
    }
    // intake towers
    this.intakes = [];
    for (const x of [-15, 15]) {
      const z = this.damFace(x);
      const tw = new THREE.Mesh(new THREE.BoxGeometry(7, 34, 6), clay); tw.position.set(x, -10, z - 2.6); tw.rotation.y = -Math.asin(x / R); tw.castShadow = tw.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(8.4, 2.4, 7.4), clay); cap.position.set(x, 8.2, z - 2.6); cap.rotation.y = tw.rotation.y; cap.castShadow = true;
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.8), new THREE.MeshBasicMaterial({ color: 0x0f193c, side: THREE.DoubleSide }));
      mouth.position.set(x, -4.5, z - 5.62); mouth.rotation.y = tw.rotation.y + Math.PI;
      this.scene.add(tw, cap, mouth); outline(tw); outline(cap); this.intakes.push(new THREE.Vector3(x, -4.5, z - 5.7));
    }
    // powerhouse at downstream toe
    const ph = new THREE.Group();
    const hall = new THREE.Mesh(new THREE.BoxGeometry(52, 15, 17), clay); hall.position.y = 7.5; hall.castShadow = hall.receiveShadow = true; ph.add(hall); outline(hall);
    for (let i = 0; i < 4; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(11, 2.2, 15), clay); bay.position.set(-18 + i * 12, 16.1, 0); bay.castShadow = true; ph.add(bay);
      const out = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 3), clay); out.position.set(-18 + i * 12, 2.5, 9.5); ph.add(out);
    }
    const sw = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 10), clay); sw.position.set(34, 4, -2); sw.castShadow = true; ph.add(sw);
    ph.position.set(2, this.bedAt(70) - 1, 74); this.scene.add(ph);
    this.powerhouse = ph.position.clone();
  }

  /* ------------------------------------------------------------ water surfaces */
  buildWater() {
    const nrm = waterNormalTexture(); nrm.repeat.set(26, 34); this.waterNormal = nrm;
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0xa9bcd4, roughness: .1, metalness: 0, transparent: true, opacity: .88, normalMap: nrm, normalScale: new THREE.Vector2(.3, .3), envMap: this.ctx.envFocus, envMapIntensity: .9, side: THREE.DoubleSide });
    const uShallow = { value: new THREE.Color(0xb3c7de) }, uDeep = { value: new THREE.Color(0x87a2c7) };
    this.waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uShallow = uShallow; sh.uniforms.uDeep = uDeep;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDepth; varying float vDepth;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = aDepth;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uShallow, uDeep; varying float vDepth;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float dd = clamp(vDepth / 16., 0., 1.);
          diffuseColor.rgb = mix(uShallow, uDeep, sqrt(dd));
          diffuseColor.a *= mix(.8, 1.06, dd) * smoothstep(0., 1.1, vDepth);   // soft shoreline, clearer shallows`);
    };
    this.waterMat.customProgramCacheKey = () => 'gsc-water-depth';
    // ONE continuous surface for river + reservoir: its height follows the river profile down into the lake level, and the
    // terrain itself cuts the shoreline. Colour and opacity follow water depth, so the shallow river deepens into the reservoir.
    const surfY = (z) => { const a = WL, b = this.bedAt(z) + 1.6, k = 1.5, h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * .25; };
    this.surfY = surfY;
    const Z0 = -420, Z1 = 44, SX = this.ctx.mobile ? 96 : 160, SZ = this.ctx.mobile ? 200 : 320;
    const wg = new THREE.PlaneGeometry(610, Z1 - Z0, SX, SZ); wg.rotateX(-Math.PI / 2); wg.translate(0, 0, (Z0 + Z1) / 2);
    const wp = wg.attributes.position, depth = new Float32Array(wp.count), wuv = wg.attributes.uv;
    for (let i = 0; i < wp.count; i++) {
      const x = wp.getX(i), z = wp.getZ(i), y = surfY(z); wp.setY(i, y);
      depth[i] = y - this.height(x, z);
      wuv.setXY(i, x * .0105, z * .0105);                     // world-space ripples: identical scale everywhere
    }
    wg.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    // drop triangles that are entirely under the terrain (less transparent overdraw)
    const src = wg.index.array, keep = [];
    for (let i = 0; i < src.length; i += 3) { const a = src[i], b = src[i + 1], c = src[i + 2]; if (Math.max(depth[a], depth[b], depth[c]) > -.6) keep.push(a, b, c); }
    wg.setIndex(keep); wg.computeVertexNormals();
    const water = new THREE.Mesh(wg, this.waterMat); water.receiveShadow = true; this.scene.add(water);
    // tailrace river below the dam
    const ribbon = (z0, z1, half, yFn) => {
      const pts = this.rs.filter(p => p.z >= z0 && p.z <= z1); const pos = [], idx = [];
      pts.forEach((p, i) => {
        const nx = pts[Math.min(i + 1, pts.length - 1)].x - pts[Math.max(i - 1, 0)].x, nz = pts[Math.min(i + 1, pts.length - 1)].z - pts[Math.max(i - 1, 0)].z;
        const l = Math.hypot(nx, nz) || 1; const lx = nz / l, lz = -nx / l; const y = yFn(p.z);
        pos.push(p.x - lx * half, y, p.z - lz * half, p.x + lx * half, y, p.z + lz * half);
        if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const uv = []; for (let i = 0; i < pos.length / 3; i++) uv.push(pos[i * 3] * .0105, pos[i * 3 + 2] * .0105); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aDepth', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(3.5), 1));
      const m = new THREE.Mesh(g, this.waterMat); m.receiveShadow = true; this.scene.add(m);
    };
    ribbon(78, 420, 10, z => this.bedAt(z) + 2.4);   // below the dam
  }

  /* ------------------------------------------------------------ flowing particles */
  buildParticles() {
    const q = this.ctx.mobile ? .5 : 1; const tex = dotTexture();
    // upstream path → into lake → converge to an intake
    const upPts = this.rs.filter(p => p.z <= 0).map(p => new THREE.Vector3(p.x, this.surfY(p.z) + .15, p.z));
    upPts.push(new THREE.Vector3(8, .15, 26), new THREE.Vector3(this.intakes[1].x, .15, this.intakes[1].z - 3));
    this.upPath = new Path(upPts).bake(4096);
    // half-width & speed profile along the path
    const NS = 300; this.upHalf = new Float32Array(NS + 1);
    for (let i = 0; i <= NS; i++) {
      const s = i / NS; const p = this.upPath.at(s, new THREE.Vector3()); const surf = p.y - .15;
      if (surf > WL + .5) { this.upHalf[i] = 6.5; continue; }
      let w = 2; while (w < 46 && this.height(p.x + w, p.z) < surf && this.height(p.x - w, p.z) < surf) w += 1.5;
      this.upHalf[i] = Math.max(3, w * .92) * (1 - smooth(.93, 1, s) * .9);
    }
    const downPts = this.rs.filter(p => p.z >= 84).map(p => new THREE.Vector3(p.x, this.bedAt(p.z) + 2.55, p.z));
    downPts.unshift(new THREE.Vector3(this.powerhouse.x, this.bedAt(80) + 2.55, 84));
    this.downPath = new Path(downPts).bake(2048);
    const mk = (n, color, size) => {
      const g = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.PointsMaterial({ color, size, map: tex, transparent: true, depthWrite: false, opacity: 1, sizeAttenuation: true, alphaTest: .02 });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts); return pts;
    };
    const r = rng(5);
    this.upN = Math.floor(11000 * q); this.downN = Math.floor(4200 * q);
    this.upPts = mk(this.upN, 0x5f78a3, .62); this.downPts = mk(this.downN, 0x5f78a3, .62);
    this.upState = new Float32Array(this.upN * 3); this.downState = new Float32Array(this.downN * 3);
    for (let i = 0; i < this.upN; i++) { this.upState[i * 3] = r(); this.upState[i * 3 + 1] = (r() * 2 - 1); this.upState[i * 3 + 2] = .7 + r() * .6; }
    for (let i = 0; i < this.downN; i++) { this.downState[i * 3] = r(); this.downState[i * 3 + 1] = (r() * 2 - 1); this.downState[i * 3 + 2] = .7 + r() * .6; }
    this.stepParticles(0, 0);
  }
  stepParticles(dt, time) {
    // tight loops (no per-particle closures): this runs every frame for ~15k particles
    const NS = this.upHalf.length - 1, H = this.upHalf;
    { const P = this.upPath, BP = P.bP, BN = P.bN, bn = P.bn, arr = this.upPts.geometry.attributes.position.array, st = this.upState, n = this.upN, k7 = 7 * 6.5 * dt / P.total;
      for (let i = 0, j = 0; i < n; i++, j += 3) {
        let s = st[j]; const hw = H[Math.min(NS, Math.round(s * NS))]; s += k7 * st[j + 2] / (hw > 3 ? hw : 3); if (s > 1) s -= 1; st[j] = s;
        const f = s * bn, k = f | 0, u = f - k, k1 = k < bn ? k + 1 : k, a = k * 3, b = k1 * 3;
        const off = st[j + 1] * H[Math.min(NS, Math.round(s * NS))] + Math.sin(time * .7 + i) * .4;
        arr[j] = BP[a] + (BP[b] - BP[a]) * u + BN[k * 2] * off; arr[j + 1] = BP[a + 1] + (BP[b + 1] - BP[a + 1]) * u; arr[j + 2] = BP[a + 2] + (BP[b + 2] - BP[a + 2]) * u + BN[k * 2 + 1] * off;
      }
      this.upPts.geometry.attributes.position.needsUpdate = true; }
    { const P = this.downPath, BP = P.bP, BN = P.bN, bn = P.bn, arr = this.downPts.geometry.attributes.position.array, st = this.downState, n = this.downN, k10 = 10 * dt / P.total;
      for (let i = 0, j = 0; i < n; i++, j += 3) {
        let s = st[j] + k10 * st[j + 2]; if (s > 1) s -= 1; st[j] = s;
        const f = s * bn, k = f | 0, u = f - k, k1 = k < bn ? k + 1 : k, a = k * 3, b = k1 * 3;
        const off = st[j + 1] * 8 * (s < .03 ? s / .03 : 1);
        arr[j] = BP[a] + (BP[b] - BP[a]) * u + BN[k * 2] * off; arr[j + 1] = BP[a + 1] + (BP[b + 1] - BP[a + 1]) * u; arr[j + 2] = BP[a + 2] + (BP[b + 2] - BP[a + 2]) * u + BN[k * 2 + 1] * off;
      }
      this.downPts.geometry.attributes.position.needsUpdate = true; }
  }

  /* ------------------------------------------------------------ the molecule (micro layer) */
  buildMicro() {
    // anchor: a point on the upstream river surface
    const a = this.rs.reduce((best, p) => Math.abs(p.z + 262) < Math.abs(best.z + 262) ? p : best, this.rs[0]);
    this.anchor = new THREE.Vector3(a.x, this.surfY(a.z) + .3, a.z);
    const i = this.rs.indexOf(a); this.flowDir = new THREE.Vector3().subVectors(this.rs[i + 3], this.rs[i - 3]).setY(0).normalize();
    const micro = new THREE.Group(); micro.position.copy(this.anchor); micro.scale.setScalar(MICRO); this.scene.add(micro); this.micro = micro;

    const mol = new THREE.Group(); micro.add(mol); this.mol = mol;
    const oMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .2, clearcoat: 1, clearcoatRoughness: .12, envMap: this.ctx.envFocus, envMapIntensity: 1.0 });
    const hMat = new THREE.MeshPhysicalMaterial({ color: 0xe3e8f1, roughness: .26, clearcoat: .8, clearcoatRoughness: .2, envMap: this.ctx.envFocus, envMapIntensity: 1.0 });
    const half = THREE.MathUtils.degToRad(104.5 / 2), bl = .98;
    const O = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 44), oMat);
    const h1 = new THREE.Mesh(new THREE.SphereGeometry(.64, 48, 32), hMat); h1.position.set(Math.sin(half) * bl, -Math.cos(half) * bl, 0);
    const h2 = h1.clone(); h2.position.x *= -1;
    mol.add(O, h1, h2); this.atoms = { O, h1, h2 };
    // electron density shell (fresnel)
    const shellMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x0f193c) }, uOpacity: { value: .4 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(clamp(1.-abs(dot(normalize(vN),normalize(vV))), 0., 1.), 3.2); gl_FragColor = vec4(uColor, f*uOpacity); }`,
      transparent: true, depthWrite: false,
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), shellMat); shell.scale.set(1.95, 1.7, 1.5); shell.position.y = -.28; mol.add(shell); this.shellMat = shellMat;
    // orbit rings + gold electrons
    this.orbits = [];
    const ringMat = new THREE.LineBasicMaterial({ color: 0x0f193c, transparent: true, opacity: .28 });
    const elecMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc8901a) });
    [[2.6, 1.15, .3, .2], [2.3, 1.0, -.9, .6], [2.9, 1.3, 1.25, -.4]].forEach(([rx, ry, rz, rxx], k) => {
      const curve = new THREE.EllipseCurve(0, 0, rx, ry); const pts = curve.getPoints(160).map(p => new THREE.Vector3(p.x, p.y, 0));
      const ln = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), ringMat);
      const grp = new THREE.Group(); grp.rotation.set(rxx, rz, k * .8); grp.position.y = -.25; grp.add(ln);
      const e = new THREE.Mesh(new THREE.SphereGeometry(.07, 16, 12), elecMat); grp.add(e);
      mol.add(grp); this.orbits.push({ curve, e, speed: .35 + k * .12, phase: k * 2.1 });
    });
    // swarm of neighbouring molecules
    const r = rng(21); const n = this.ctx.mobile ? 200 : 340;
    const molGeo = (a, b, c, d) => mergeGeometries([new THREE.SphereGeometry(1, a, b), new THREE.SphereGeometry(.64, c, d).translate(Math.sin(half) * bl, -Math.cos(half) * bl, 0), new THREE.SphereGeometry(.64, c, d).translate(-Math.sin(half) * bl, -Math.cos(half) * bl, 0)]);
    const swMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: .3, metalness: 0, transparent: true, envMap: this.ctx.envFocus, envMapIntensity: .8 });
    this.swarmState = [];
    for (let k = 0; k < n; k++) {
      const dir = new THREE.Vector3(r() * 2 - 1, (r() * 2 - 1) * .8, r() * 2 - 1).normalize(); const rad = 5 + Math.pow(r(), .7) * 70;
      this.swarmState.push({ p: dir.multiplyScalar(rad), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), ax: new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(), w: (r() - .5) * 1.2, s: .85 + r() * .3 });
    }
    // near neighbours (within ~22 units of the hero) get round spheres; the rest are low-poly
    const nearIdx = [], farIdx = []; this.swarmState.forEach((st, k) => (st.p.length() < 22 ? nearIdx : farIdx).push(k));
    const near = new THREE.InstancedMesh(molGeo(20, 14, 16, 10), swMat, nearIdx.length), far = new THREE.InstancedMesh(molGeo(10, 7, 8, 6), swMat, farIdx.length);
    for (const m of [near, far]) { m.frustumCulled = false; micro.add(m); }
    this.swarmSlots = [...nearIdx.map((k, i) => [near, i, k]), ...farIdx.map((k, i) => [far, i, k])];
    this.swarm = new THREE.Group(); this.swarmMeshes = [near, far]; this.swMat = swMat;
    // mid-scale cloud
    const cn = this.ctx.mobile ? 3000 : 6000; const cp = new Float32Array(cn * 3);
    for (let k = 0; k < cn; k++) { const d = new THREE.Vector3(r() * 2 - 1, (r() * 2 - 1) * .6, r() * 2 - 1).normalize().multiplyScalar(40 + Math.pow(r(), .6) * 700); cp.set([d.x, d.y, d.z], k * 3); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    this.cloud = new THREE.Points(cg, new THREE.PointsMaterial({ color: 0x5f78a3, size: 1.3 * MICRO, map: dotTexture(), transparent: true, depthWrite: false, alphaTest: .02 }));
    this.cloud.frustumCulled = false; micro.add(this.cloud);
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion();
  }

  buildLabels() {
    const L = this.ctx.labels, k = this.key, m = this.mol;
    const wp = (obj, off = [0, 0, 0]) => (v) => obj.localToWorld(v.set(...off));
    L.add(k, { pos: wp(this.atoms.O, [0, .95, 0]), title: 'H₂O', range: [-.05, .3], side: 'right' });
  }

  buildCamera() {
    this.dirHero = new THREE.Vector3(.95, .28, .55).normalize();
    this.dirEnd = new THREE.Vector3(.28, .82, -.5).normalize();
    const A = this.anchor; const zoomEnd = A.clone().addScaledVector(this.dirEnd, 64);
    const lookEnd = A.clone().addScaledVector(this.flowDir, 26);
    this.zoomEndPose = { p: zoomEnd, l: lookEnd };
    const i = this.intakes[1];
    this.path = cameraPath([
      { t: .62, p: zoomEnd.toArray(), l: lookEnd.toArray(), fov: 34 },
      { t: .71, p: [-40, 128, -372], l: [4, -6, -70], fov: 36 },
      { t: .79, p: [62, 118, -118], l: [0, -8, 44], fov: 36 },
      { t: .875, p: [22, 24, -34], l: [i.x - 2, i.y + 2, i.z + 4], fov: 38 },
      { t: 1, p: [i.x + .4, i.y + .2, i.z - 7], l: [i.x, i.y - .2, i.z + 6], fov: 46 },
    ]);
  }

  build() {
    const S = this.scene;
    S.background = PAL.paper.clone();
    S.fog = new THREE.Fog(PAL.paper.clone(), 1, 1600);
    S.environment = this.ctx.envFocus; S.environmentIntensity = .32;
    S.add(new THREE.HemisphereLight(0xffffff, 0xcfc8ba, .62));
    const sun = new THREE.DirectionalLight(0xfff6ea, 3.3); sun.position.set(-210, 300, -110); sun.target.position.set(0, -20, -40);
    sun.castShadow = true; const sc = sun.shadow.camera; sc.left = -330; sc.right = 330; sc.top = 440; sc.bottom = -440; sc.near = 10; sc.far = 900;
    sun.shadow.mapSize.set(this.ctx.mobile ? 1024 : 2048, this.ctx.mobile ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .6;
    S.add(sun, sun.target);
    const fill = new THREE.DirectionalLight(0xe8eefc, .35); fill.position.set(120, 80, 160); S.add(fill);
    this.riverSample(); this.buildTerrain(); this.buildDam(); this.buildWater(); this.buildParticles(); this.buildMicro(); this.buildLabels(); this.buildCamera();
  }

  beforeRender(r) { this.staticShadows(r); }

  /* ------------------------------------------------------------ per frame */
  update(t, dt, time) {
    const cam = this.camera, A = this.anchor;
    // molecule motion
    this.mol.rotation.y = time * .16 + t * 2.2; this.mol.rotation.x = Math.sin(time * .21) * .18 + .15; this.mol.rotation.z = Math.sin(time * .13) * .1;
    for (const o of this.orbits) { const u = (time * o.speed + o.phase) % 1; const p = o.curve.getPoint(u); o.e.position.set(p.x, p.y, 0); }

    // camera: powers-of-ten zoom, then keyframed flight
    let dist;
    if (t < .62) {
      const zt = smooth(.2, .62, t);
      const d0 = lerp(12.5, 9.4, ease.out(clamp(t / .2))) * MICRO, d1 = 64;
      dist = d0 * Math.pow(d1 / d0, zt * zt * (3 - 2 * zt) * .65 + zt * .35);
      const dir = this.tmp.copy(this.dirHero).lerp(this.dirEnd, ease.inOut(smooth(.22, .62, t))).normalize();
      cam.position.copy(A).addScaledVector(dir, dist);
      this.target.copy(A).addScaledVector(this.flowDir, dist * .4 * smooth(.4, .62, t));
      cam.lookAt(this.target);
      this.setFov(34);
    } else {
      const o = this.path(t, cam); this.target.copy(o.target); dist = 64;
      const ground = this.height(cam.position.x, cam.position.z);
      if (t < .9 && cam.position.y < ground + 5) cam.position.y = ground + 5;
    }
    this.parallax(this.target, t < .62 ? .035 : .02);
    cam.near = clamp(dist * .04, .0003, .5); cam.far = clamp(dist * 60, 2, 3000); cam.updateProjectionMatrix();

    // fog follows scale
    const fog = this.scene.fog; const zf = smooth(.56, .7, t);
    fog.near = lerp(dist * 1.4, 520, zf); fog.far = lerp(dist * 13, 1900, zf);
    this.waterMat.opacity = .88 * smooth(3, 14, dist); this.waterMat.visible = dist > 2.5;

    // layer visibility by scale
    const vis = (lo, hi, d) => smooth(lo, hi, d);
    const swarmA = 1 - vis(.06, .28, dist);
    this.swMat.opacity = swarmA; this.swarm.visible = swarmA > .01; for (const m of this.swarmMeshes) m.visible = this.swarm.visible;
    this.cloud.material.opacity = vis(.03, .09, dist) * (1 - vis(.9, 4, dist)); this.cloud.visible = this.cloud.material.opacity > .01;
    this.mol.visible = dist < 1.5;
    this.shellMat.uniforms.uOpacity.value = .55 * (1 - vis(.02, .05, dist));
    const riverA = vis(1.2, 6, dist); this.upPts.material.opacity = riverA; this.downPts.material.opacity = riverA;

    // swarm drift
    if (this.swarm.visible) {
      const flow = this.flowDir, m = this._m;
      for (const [mesh, i, k] of this.swarmSlots) {
        const s = this.swarmState[k];
        s.p.addScaledVector(flow, dt * 1.6 * s.s); s.p.y += Math.sin(time * .8 + k) * dt * .3;
        if (s.p.dot(flow) > 75) s.p.addScaledVector(flow, -150);
        s.q.multiply(this._q.setFromAxisAngle(s.ax, s.w * dt));
        m.compose(s.p, s.q, this._s.setScalar(1)); mesh.setMatrixAt(i, m);
      }
      for (const mesh of this.swarmMeshes) mesh.instanceMatrix.needsUpdate = true;
    }
    this.cloud.rotation.y = time * .004;
    if (riverA > .01) this.stepParticles(Math.min(dt, .05), time);
    this.waterNormal.offset.set(time * .004, -time * .012);

    // framing: subject right during hero, left for chapter 02
    this.setFrame(lerp(.17, -.13, smooth(.5, .62, t)) * (1 - smooth(.86, .95, t)), .14 * (1 - smooth(.2, .4, t)));
  }
}
