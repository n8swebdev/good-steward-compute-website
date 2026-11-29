import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { StoryScene } from './base.js';
import { PAL, clamp, lerp, smooth, invlerp, ease, makeNoise2D, fbm, rng, catenary, cameraPath } from '../util.js';
import { NOISE_GLSL, Path, GlowPoints, PulseRings, noiseTexture } from '../fx.js';

const SUN_EL = THREE.MathUtils.degToRad(4.2), SUN_AZ = THREE.MathUtils.degToRad(-24);

export class SiteScene extends StoryScene {
  constructor(ctx) {
    super(ctx, { mode: 'real', fov: 42, near: .3, far: 14000 });
    this.key = 'site';
    this.bloom = { strength: .42, radius: .7, threshold: 1.05 };
    this.grade = { vignette: .3, ca: 0, exposure: .82 };
    this.renderScale = 'mid';
    this.noise = makeNoise2D(91);
    this.sunDir = new THREE.Vector3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), -Math.cos(SUN_AZ) * Math.cos(SUN_EL)).normalize();
    this.v = new THREE.Vector3();
  }

  rawHeight(x, z) {
    const n = this.noise;
    return fbm(n, x * .0011, z * .0011, 5) * 58 + fbm(n, x * .0042 + 5, z * .0042, 3) * 7 + Math.max(0, -z - 900) * .02;
  }
  height(x, z) {
    const h = this.rawHeight(x, z); const pad = this.padY ?? 0;
    const d = Math.max(Math.abs(x) / 1.7, Math.abs(z)); // elongated pad
    return lerp(pad, h, smooth(105, 190, d));
  }

  build() {
    const S = this.scene; const mobile = this.ctx.mobile;
    this.padY = this.rawHeight(0, 0);
    // sky
    const sky = new Sky(); sky.scale.setScalar(11000); const u = sky.material.uniforms;
    u.turbidity.value = 7.5; u.rayleigh.value = 2.4; u.mieCoefficient.value = .0055; u.mieDirectionalG.value = .86; u.sunPosition.value.copy(this.sunDir);
    S.add(sky); this.sky = sky;
    // environment from sky
    const pm = new THREE.PMREMGenerator(this.ctx.renderer); const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000); Object.assign(sky2.material.uniforms, {}); for (const k in u) sky2.material.uniforms[k].value = u[k].value; envScene.add(sky2);
    const env = pm.fromScene(envScene, .02).texture; S.environment = env; pm.dispose();
    this.fogColor = new THREE.Color(0xc8a888);
    S.fog = new THREE.FogExp2(this.fogColor, .00052);

    const sun = new THREE.DirectionalLight(0xffcf98, 4.6); sun.position.copy(this.sunDir).multiplyScalar(900); sun.target.position.set(0, this.padY, 0);
    sun.castShadow = true; const sc = sun.shadow.camera; sc.left = -420; sc.right = 420; sc.top = 320; sc.bottom = -320; sc.near = 100; sc.far = 2200;
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = 1.2;
    S.add(sun, sun.target); this.sun = sun;
    S.add(new THREE.HemisphereLight(0xb4c6e2, 0x6a5532, 1.05));

    this.shadowDirty = 3;
    this.camSamples = [[70, 470], [52, 400], [-70, 300], [-250, 190], [-150, 250], [-6, 322]].flatMap(([x, z], i, a) => i ? Array.from({ length: 12 }, (_, k) => ({ x: lerp(a[i - 1][0], x, k / 12), z: lerp(a[i - 1][1], z, k / 12) })) : []);
    this.buildTerrain(mobile); this.buildMountains(); this.buildTrees(mobile); this.buildGrass(mobile); this.buildFeeder(); this.buildCampus(); this.buildMist(); this.buildBirds(); this.buildLabels();
    const Y = this.padY;
    this.path = cameraPath([
      { t: 0, p: [70, Y + 3.6, 470], l: [10, Y + 30, -500], fov: 44 },
      { t: .18, p: [52, Y + 5, 400], l: [0, Y + 12, 0], fov: 40 },
      { t: .42, p: [-70, Y + 26, 300], l: [-20, Y + 8, 0], fov: 40 },
      { t: .62, p: [-200, Y + 48, 215], l: [-40, Y + 6, -15], fov: 40 },
      { t: .8, p: [-110, Y + 95, 235], l: [-16, Y + 2, -8], fov: 40 },
      { t: 1, p: [-20, Y + 560, 72], l: [-20, Y, -4], fov: 40 },  // straight up: the campus becomes a point on the map
    ]);
  }

  buildTerrain(mobile) {
    const SIZE = 5200, SEG = mobile ? 180 : 300;
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    // colour baked per vertex (was per-pixel noise): meadow greens/golds, darker patches, earthy slopes
    const n = this.noise, nm = g.attributes.normal, col = new Float32Array(p.count * 3), C = new THREE.Color(), D = new THREE.Color();
    const dry = new THREE.Color(.56, .47, .24), green = new THREE.Color(.27, .31, .12), deep = new THREE.Color(.17, .21, .08), earth = new THREE.Color(.38, .30, .2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const n1 = fbm(n, x * .002 + 40, z * .002, 4), n2 = fbm(n, x * .015 - 9, z * .015, 3), n3 = n(x * .09, z * .09);
      C.copy(green).lerp(dry, smooth(-.25, .45, n1)); C.lerp(deep, smooth(.15, .6, n2) * .55); C.multiplyScalar(.9 + n3 * .08);
      C.lerp(earth, smooth(.12, .4, 1 - nm.getY(i)) * .6); C.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, envMapIntensity: .55 });
    this.terrain = new THREE.Mesh(g, m); this.terrain.receiveShadow = true; this.scene.add(this.terrain);
  }

  buildMountains() {
    // distant ranges: overlap under the land (no sky gap), smooth ridgelines, aerial perspective instead of flat fog
    const A = 540, R = 40, pos = [], idx = []; const n = this.noise;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const a = i / A * Math.PI * 2, r = lerp(2150, 7200, Math.pow(j / R, 1.2));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const big = fbm(n, x * .00019 + 20, z * .00019, 4) * .5 + .5, ridge = 1 - Math.abs(fbm(n, x * .0006 - 7, z * .0006, 3));
      const rise = smooth(2700, 4600, r);
      const h = (Math.pow(big, 1.7) * 640 + ridge * 90) * rise + fbm(n, x * .0013, z * .0013, 3) * 40 - 90 * (1 - rise);
      pos.push(x, h, z);
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 1, envMapIntensity: .5 }); m.fog = false;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSun = { value: this.sunDir };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun;')
        .replace('#include <opaque_fragment>', `
          float dist = length(vViewPosition);
          vec3 vdir = normalize(-vViewPosition); vec3 sunV = normalize((viewMatrix*vec4(uSun,0.)).xyz);
          float toward = pow(max(0., dot(-vdir, sunV)), 4.);
          vec3 haze = mix(vec3(.62,.6,.66), vec3(1.,.8,.6), toward);
          float k = clamp(.38 + smoothstep(2600., 7000., dist)*.5, 0., .9);
          outgoingLight = mix(outgoingLight, haze, k);
          #include <opaque_fragment>`);
    };
    this.scene.add(new THREE.Mesh(g, m));
  }

  buildTrees(mobile) {
    const r = rng(14); const n = this.noise; const count = mobile ? 300 : 700;
    const blob = (s, y, ox, oz, det = 1) => { let g = new THREE.IcosahedronGeometry(s, det); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i); const k = 1 + n(x * 1.3 + ox, z * 1.3 + yy) * .18; p.setXYZ(i, x * k + ox, yy * k * .9 + y, z * k + oz); } g.computeVertexNormals(); return g; };
    const mkCrown = (det) => mergeGeometries([blob(1, 1.2, 0, 0, det), blob(.75, 1.75, .45, .2, det), blob(.7, 1.0, -.5, -.3, det), blob(.6, 2.2, -.1, .1, det)].map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-3); m.computeVertexNormals(); return m; }));
    // two levels of detail, assigned once: trees that the camera never comes near use a quarter of the triangles
    const crown = mkCrown(1), crownLo = mkCrown(0);
    const trunk = new THREE.CylinderGeometry(.06, .1, 1.2, 6); trunk.translate(0, .6, 0);
    const folMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, envMapIntensity: .5 });
    folMat.onBeforeCompile = (sh) => {
      sh.uniforms.uSun = { value: this.sunDir };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOP; uniform vec3 uSun;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          float lf = sin(vOP.x*9.1+vOP.y*4.3)*cos(vOP.z*8.7-vOP.y*5.9) + .5*sin(vOP.x*19.+vOP.z*17.);
          normal = normalize(normal + vec3(lf*.4, lf*.2, -lf*.35));
          diffuseColor.rgb *= .78 + .3*smoothstep(-.6,.8,lf);`)
        .replace('#include <opaque_fragment>', `float back = pow(max(0., dot(normalize(-vViewPosition), -normalize((viewMatrix*vec4(uSun,0.)).xyz))), 3.);
          outgoingLight += vec3(1.,.66,.28) * back * .22 * diffuseColor.rgb * 3.;
          #include <opaque_fragment>`);
    };
    const fol = new THREE.InstancedMesh(crown, folMat, count), folLo = new THREE.InstancedMesh(crownLo, folMat, count); let kLo = 0;
    const tr = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x3a3026, roughness: 1 }), count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color(); let k = 0; let guard = 0;
    while (k < count && guard++ < 40000) {
      // clusters + hedgerows, avoid pad & near camera opening
      const cl = r() < .55; let x, z;
      if (cl) { const cx = Math.floor(r() * 9); x = (fbm(n, cx * 3.1, 1) * 2600) + (r() - .5) * 220; z = (fbm(n, 1, cx * 2.7) * 2600) - 600 + (r() - .5) * 180; }
      else { x = (r() - .5) * 3600; z = -200 - r() * 2600 + (r() < .3 ? 2200 : 0); const hedge = Math.abs(Math.sin(x * .004 + fbm(n, x * .001, 3) * 3)); if (hedge > .25 && r() < .8) continue; }
      if (Math.abs(x) < 300 && Math.abs(z) < 190) continue;
      if (Math.hypot(x - 60, z - 440) < 140) continue;
      if (this.camSamples.some(c => Math.hypot(c.x - x, c.z - z) < 70)) continue;
      if (this.camSamples.some(c => { const L = Math.hypot(c.x, c.z); const u = clamp((x * c.x + z * c.z) / (L * L)); return Math.hypot(x - c.x * u, z - c.z * u) < 40; })) continue;
      const y = this.height(x, z); const h = 7 + r() * 9; const w = h * (.5 + r() * .25);
      s.set(w, h * .55, w); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
      const near = this.camSamples.some(cs => Math.hypot(cs.x - x, cs.z - z) < 420);
      m.compose(new THREE.Vector3(x, y + h * .25, z), q, s);
      c.setHSL(.2 + r() * .06, .38 + r() * .15, .14 + r() * .08);
      if (near) { fol.setMatrixAt(k - kLo, m); fol.setColorAt(k - kLo, c); } else { folLo.setMatrixAt(kLo, m); folLo.setColorAt(kLo, c); kLo++; }
      m.compose(new THREE.Vector3(x, y - .2, z), q, new THREE.Vector3(h * .5, h * .4, h * .5)); tr.setMatrixAt(k, m); k++;
    }
    fol.count = k - kLo; folLo.count = kLo; tr.count = k;
    for (const f of [fol, folLo]) { f.castShadow = true; f.receiveShadow = true; }
    tr.castShadow = true;
    this.scene.add(fol, folLo, tr);
  }

  buildGrass(mobile) {
    const N = mobile ? 30000 : 64000; const r = rng(3);
    const base = new THREE.BufferGeometry();
    const w = .075; base.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * .8, .6, 0, w * .8, .6, 0, 0, 1, 0], 3));
    base.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; g.instanceCount = N;
    const iPos = new Float32Array(N * 3), iPar = new Float32Array(N * 4);
    const cam0 = new THREE.Vector2(60, 430);
    // blades go where the camera looks during the low opening shot (a wedge ahead of it), nearest first for LOD trimming
    const pts = [];
    for (let i = 0; i < N; i++) {
      const fz = Math.pow(r(), 1.35), z = 482 - fz * 360, spread = 40 + fz * 150;
      const x = 62 + (r() * 2 - 1) * spread - fz * 40;
      pts.push([x, z, Math.hypot(x - cam0.x, z - cam0.y)]);
    }
    pts.sort((a, b) => a[2] - b[2]);
    for (let i = 0; i < N; i++) {
      const [x, z] = pts[i];
      iPos[i * 3] = x; iPos[i * 3 + 1] = this.height(x, z) - .05; iPos[i * 3 + 2] = z;
      iPar[i * 4] = r() * 6.28; iPar[i * 4 + 1] = .35 + Math.pow(r(), 2) * .7 + (this.noise(x * .02, z * .02) > .3 ? .3 : 0); iPar[i * 4 + 2] = (r() - .5) * .5; iPar[i * 4 + 3] = r();
    }
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3)); g.setAttribute('iPar', new THREE.InstancedBufferAttribute(iPar, 4));
    this.grassMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSun: { value: this.sunDir }, uFogColor: { value: this.fogColor }, uFogDensity: { value: .00052 }, uFade: { value: 1 } },
      vertexShader: `
        attribute vec3 iPos; attribute vec4 iPar; uniform float uTime; uniform vec3 uSun; uniform float uFade;
        varying float vY; varying float vVar; varying float vBack; varying float vFog; varying float vSide;
        void main(){
          float h = iPar.y * uFade; float y = position.y;
          float wn = sin(iPos.x*.09 + uTime*1.3 + sin(iPos.z*.05)) * cos(iPos.z*.07 + uTime*.9);
          float gust = sin(iPos.x*.012 + iPos.z*.008 - uTime*.6);
          float bend = (iPar.z + wn*.55 + gust*.35 + .25 + sin(uTime*2.1 + iPos.x*.7 + iPos.z*.3)*.06) * y*y;
          float c = cos(iPar.x), s = sin(iPar.x);
          vec3 r = vec3(position.x*c, y*h, position.x*s);
          r.x += bend*h*.55; r.z += bend*h*.2; r.y -= abs(bend)*bend*h*.1;
          vec3 wp = iPos + r;
          vec4 mv = viewMatrix*vec4(wp,1.);
          gl_Position = projectionMatrix*mv;
          vY = y; vVar = iPar.w; vSide = position.x;
          vec3 vd = normalize(wp - cameraPosition);
          vBack = pow(max(0., dot(vd, normalize(uSun))), 3.);
          vFog = -mv.z;
        }`,
      fragmentShader: `uniform vec3 uFogColor; uniform float uFogDensity; varying float vY; varying float vVar; varying float vBack; varying float vFog; varying float vSide;
        void main(){
          vec3 base = mix(vec3(.11,.13,.05), vec3(.2,.22,.08), vVar);
          vec3 tip = mix(vec3(.62,.52,.25), vec3(.42,.45,.18), vVar*vVar);
          vec3 c = mix(base, tip, smoothstep(0.,1.,vY));
          c *= .78 + .22*smoothstep(-.06,.06,vSide);
          c += vec3(1.,.72,.36) * vBack * vY * vY * .9;
          c *= 1.15;
          float f = 1. - exp(-uFogDensity*uFogDensity*vFog*vFog);
          gl_FragColor = vec4(mix(c, uFogColor, clamp(f,0.,1.)), 1.);
        }`,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, this.grassMat); mesh.frustumCulled = false; this.scene.add(mesh); this.grass = mesh; this.grassN = N;
  }

  buildFeeder() {
    const Y = (x, z) => this.height(x, z);
    const ctrl = [[-1800, -700], [-1200, -460], [-700, -240], [-380, -90], [-196, -6]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(ctrl); const L = curve.getLength(); const n = Math.floor(L / 70);
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3d30, roughness: .9 });
    const pole = new THREE.CylinderGeometry(.16, .22, 13, 8); pole.translate(0, 6.5, 0);
    const arm = new THREE.BoxGeometry(3.4, .16, .16); arm.translate(0, 12.2, 0);
    const poles = new THREE.InstancedMesh(mergeGeometries([pole, arm]), wood, n + 1);
    const m = new THREE.Matrix4(); const tops = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n; const p = curve.getPointAt(u); const t = curve.getTangentAt(u); const y = Y(p.x, p.z); const yaw = Math.atan2(t.x, t.z);
      m.makeRotationY(yaw).setPosition(p.x, y, p.z); poles.setMatrixAt(i, m);
      tops.push([-1.5, 0, 1.5].map(dx => new THREE.Vector3(dx, 12.45, 0).applyMatrix4(m)));
    }
    poles.castShadow = true; this.scene.add(poles);
    this.feeders = [];
    const wireMat = new THREE.LineBasicMaterial({ color: 0x2a2620, transparent: true, opacity: .8 });
    for (let k = 0; k < 3; k++) {
      const pts = []; for (let i = 0; i < tops.length - 1; i++) { const c = catenary(tops[i][k], tops[i + 1][k], 1.4, 10); if (i) c.shift(); pts.push(...c); }
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat)); this.feeders.push(new Path(pts));
    }
    this.feedGlow = new GlowPoints(3 * 16, { color: 0xffbf55, intensity: 2.4, size: 2.4 }); this.scene.add(this.feedGlow.points);
  }

  /** Proposed campus as a solid architectural massing model: matte, softly translucent, lit by the low sun. */
  buildCampus() {
    const Y = this.padY; const g = new THREE.Group(); this.campus = g; g.position.y = Y; this.scene.add(g);
    this.massMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e7, roughness: .62, metalness: 0, transparent: true, opacity: .95, envMapIntensity: .7 });
    this.massMat.onBeforeCompile = (sh) => {
      sh.uniforms.uRim = { value: new THREE.Color(0xffc879) }; this.massMat.userData.sh = sh;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
        .replace('#include <opaque_fragment>', `float rim = pow(clamp(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 0., 1.), 3.);
          outgoingLight += uRim * rim * .35;
          #include <opaque_fragment>`);
    };
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0xd9a63a, transparent: true, opacity: .7 });
    const add = (w, h, d, x, z, y0 = 0) => {
      const geo = new THREE.BoxGeometry(w, h, d); geo.translate(0, h / 2, 0);
      // translucent massing at a 4° sun casts only a faint shadow; not casting keeps the shadow map static (drawn once),
      // so the rise no longer re-renders 700 trees into the shadow map every frame
      const m = new THREE.Mesh(geo, this.massMat); m.position.set(x, y0, z); m.castShadow = false; m.receiveShadow = true; g.add(m);
      edges.push(new THREE.EdgesGeometry(geo).translate(x, y0, z)); return m;
    };
    const edges = [];
    add(128, 14, 38, -14, -34); add(128, 14, 38, -14, 30);
    add(34, 10, 26, 82, -2);
    for (const z of [-34, 30]) for (let i = 0; i < 12; i++) add(7.2, 2.2, 3.2, -70 + i * 10.2, z - 9, 14), add(7.2, 2.2, 3.2, -70 + i * 10.2, z + 9, 14);
    for (let i = 0; i < 3; i++) add(6, 6, 5, -150, -28 + i * 14);
    add(16, 3, 8, -150, 30); add(24, 3.5, 10, 60, 44); add(24, 3.5, 10, 60, -48);
    g.add(new THREE.LineSegments(mergeGeometries(edges), this.edgeMat));   // one draw call for all gold edges
    // footprint on the ground
    const fp = [], gold = (x0, z0, x1, z1) => fp.push(x0, Y + .25, z0, x1, Y + .25, z1);
    const X0 = -175, X1 = 112, Z0 = -70, Z1 = 64; gold(X0, Z0, X1, Z0); gold(X1, Z0, X1, Z1); gold(X1, Z1, X0, Z1); gold(X0, Z1, X0, Z0);
    for (const [x, z, sx, sz] of [[X0, Z0, 1, 1], [X1, Z0, -1, 1], [X1, Z1, -1, -1], [X0, Z1, 1, -1]]) { gold(x - sx * 8, z, x - sx * 22, z); gold(x, z - sz * 8, x, z - sz * 22); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    this.footMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0xe8b84b).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false });
    this.scene.add(new THREE.LineSegments(fg, this.footMat));
    // the headroom rings again, now at full scale on open ground
    this.rings = new PulseRings({ center: new THREE.Vector3(-20, Y + .35, -2), minR: 40, maxR: 240, count: 3, color: new THREE.Color(0xe8b84b).multiplyScalar(1.4), width: .006, additive: true, speed: .09, opacity: .7 });
    this.scene.add(this.rings.group);
  }

  /** Sun, land and trees are static: the shadow map is drawn once (warm-up) and never again. */
  beforeRender(r) { r.shadowMap.autoUpdate = false; if (this.shadowDirty > 0) { r.shadowMap.needsUpdate = true; this.shadowDirty--; } }

  buildMist() {
    // low golden mist that pools in the hollows; fades near the camera so the lens never 'hits' a layer
    this.mistMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xf0cfa0) }, uSun: { value: this.sunDir }, uCamY: { value: 0 }, uA: { value: 1 }, uNoise: { value: noiseTexture(256, 12) } },
      vertexShader: `varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vec4 mv = viewMatrix*w; vD = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `
        uniform float uTime, uCamY, uA; uniform vec3 uColor, uSun; uniform sampler2D uNoise; varying vec3 vW; varying float vD;
        void main(){
          float n = texture2D(uNoise, vW.xz*.0009 + vec2(uTime*.0015, uTime*.0005)).r*.65 + texture2D(uNoise, vW.xz*.0023 - vec2(uTime*.002, 0.)).r*.35;
          float a = smoothstep(.42, .8, n) * .16;
          a *= smoothstep(30., 140., vD) * (1. - smoothstep(900., 1800., vD));
          a *= smoothstep(1.5, 6., abs(uCamY - vW.y));
          vec3 v = normalize(vW - cameraPosition);
          float glow = pow(max(0., dot(v, normalize(uSun))), 6.);
          gl_FragColor = vec4(uColor*(1. + glow*1.4), a*uA);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mist = [];
    for (const dy of [-4, 4]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2), this.mistMat); m.position.set(0, this.padY + dy, 0); m.renderOrder = 2; this.scene.add(m); this.mist.push(m); }
  }

  buildBirds() {
    const n = 11, pos = []; for (let i = 0; i < n; i++) pos.push(-1, 0, .4, 0, 0, 0, 0, 0, 0, 1, 0, .4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.birds = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1e1a16, transparent: true, opacity: .75 })); this.birds.frustumCulled = false; this.scene.add(this.birds);
    const r = rng(8); this.birdOff = Array.from({ length: n }, (_, i) => new THREE.Vector3((r() - .5) * 30, (r() - .5) * 8, i === 0 ? 0 : Math.abs(i - n / 2) * 4 + r() * 6)); this.birdPh = Array.from({ length: n }, () => r() * 6);
  }

  buildLabels() {
    const L = this.ctx.labels, k = this.key, Y = this.padY;
    L.add(k, { pos: new THREE.Vector3(-14, Y + 17, -34), title: 'Site 01', sub: 'Proposed · 18 MW', range: [.3, .9], side: 'right', cls: 'big' });
  }

  update(t, dt, time) {
    const cam = this.camera; const o = this.path(t, cam); this.target.copy(o.target);
    // after the story settles, keep breathing
    this.parallax(this.target, .018);
    const gy = this.height(cam.position.x, cam.position.z); if (cam.position.y < gy + 1.4) cam.position.y = gy + 1.4;
    this.sky.position.copy(cam.position);
    this.grassMat.uniforms.uTime.value = time;
    // grass only matters near the ground: shrink it away as the camera climbs, then stop drawing it
    const camH = cam.position.y - gy, gf = 1 - smooth(18, 38, camH);
    this.grassMat.uniforms.uFade.value = .25 + .75 * gf; this.grass.visible = gf > .01;
    this.grass.geometry.instanceCount = Math.max(1000, Math.floor(this.grassN * (.35 + .65 * gf)));

    // proposed campus: rises once as the site is revealed, then holds as a softly breathing massing model
    const show = smooth(.18, .34, t); const rise = ease.inOut(smooth(.2, .38, t));
    const ry = Math.max(.001, rise); if (Math.abs(this.campus.scale.y - ry) > 1e-4) this.campus.scale.y = ry;
    this.campus.visible = show > .002;
    const breathe = .46 + .08 * (.5 + .5 * Math.sin(time * .8));
    this.massMat.opacity = show * breathe; this.edgeMat.opacity = show * (.6 + .15 * (.5 + .5 * Math.sin(time * .8 + 1.2)));
    this.footMat.opacity = show * .55;
    this.rings.update(time, show * .8);
    this.mistMat.uniforms.uTime.value = time; this.mistMat.uniforms.uCamY.value = cam.position.y;

    // energy arriving on the feeder
    const F = this.feedGlow; let k = 0; const fa = smooth(.1, .3, t);
    for (let c = 0; c < 3; c++) for (let i = 0; i < 16; i++, k++) { const s = (time * .022 + i / 16 + c * .01) % 1; this.feeders[c].at(s, this.v); F.set(k, this.v, 2.6, fa * smooth(0, .05, s) * (1 - smooth(.94, 1, s))); }
    F.commit(); F.setScale(this.h * this.ctx.dpr, cam.fov);

    // birds crossing the low sun
    const bp = this.birds.geometry.attributes.position.array; const bc = new THREE.Vector3(lerp(-900, 900, ((time * .012) % 1)), this.padY + 120, -620);
    this.birdOff.forEach((off, i) => { const f = Math.sin(time * 7 + this.birdPh[i]) * .9; const c = bc.clone().add(off); const s = 2.2;
      bp.set([c.x - s, c.y + f, c.z + .3 * s, c.x, c.y, c.z, c.x, c.y, c.z, c.x + s, c.y + f, c.z + .3 * s], i * 12); });
    this.birds.geometry.attributes.position.needsUpdate = true;

    this.setFrame(lerp(0, .14, smooth(.12, .22, t)) * (1 - smooth(.74, .9, t)), lerp(.14, 0, smooth(.74, .9, t)));
  }
}
