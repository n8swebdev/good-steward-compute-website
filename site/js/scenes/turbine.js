import * as THREE from 'three';
import { StoryScene } from './base.js';
import { PAL, clamp, lerp, smooth, rng, cameraPath } from '../util.js';
import { clayMaterial, Path, GlowPoints, outline } from '../fx.js';

const TAU = Math.PI * 2;
const PHI_MAX = 5.75;
const spiralR = (phi) => lerp(6.3, 3.95, phi / PHI_MAX);       // centreline radius
const spiralT = (phi) => lerp(2.05, .42, Math.pow(phi / PHI_MAX, .9)); // tube radius

/** Tube with variable radius along a function center(u)/radius(u). */
function varTube(center, radius, segs = 120, radial = 28) {
  const pos = [], nor = [], idx = []; const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Vector3(), c2 = new THREE.Vector3();
  let prevN = null;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs; center(u, c); center(Math.min(1, u + 1e-3), c2); if (u >= 1) { center(u - 1e-3, c2); T.subVectors(c, c2).normalize(); } else T.subVectors(c2, c).normalize();
    if (!prevN) { N.crossVectors(T, Math.abs(T.y) > .9 ? new THREE.Vector3(1, 0, 0) : up).normalize(); prevN = N.clone(); }
    else { N.copy(prevN).sub(T.clone().multiplyScalar(prevN.dot(T))).normalize(); prevN.copy(N); }
    B.crossVectors(T, N).normalize(); const r = radius(u);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU; const nx = Math.cos(a), ny = Math.sin(a);
      const n = new THREE.Vector3().addScaledVector(N, nx).addScaledVector(B, ny);
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

function ringLathe(rIn, rOut, y0, y1, segs = 128) {
  const p = [[rIn, y0], [rOut, y0], [rOut, y1], [rIn, y1], [rIn, y0]].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(p, segs);
}

export class TurbineScene extends StoryScene {
  constructor(ctx) {
    super(ctx, { mode: 'focus', fov: 46, near: .1, far: 600 });
    this.key = 'turbine';
    this.bloom = { strength: .55, radius: .45, threshold: 1.5 };
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3();
  }

  build() {
    const S = this.scene; const mobile = this.ctx.mobile;
    S.background = PAL.paper.clone(); S.fog = new THREE.Fog(PAL.paper.clone(), 70, 240); S.environment = this.ctx.envFocus; S.environmentIntensity = .34;
    S.add(new THREE.HemisphereLight(0xffffff, 0xcfc8ba, .6));
    const key = new THREE.DirectionalLight(0xfff7ec, 3.3); key.position.set(-18, 40, 26); key.castShadow = true;
    const sc = key.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 40; sc.bottom = -30; sc.far = 120; key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); key.shadow.bias = -.0003; key.shadow.normalBias = .04;
    S.add(key); const rimL = new THREE.DirectionalLight(0xe6edff, .7); rimL.position.set(30, 10, -30); S.add(rimL);

    // ground cyc
    const floor = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.ShadowMaterial({ opacity: .18, color: 0x0f193c }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -11; floor.receiveShadow = true; S.add(floor);

    const planeTop = new THREE.Plane(new THREE.Vector3(0, -1, 0), .2);      // keep y < .2
    const planeFront = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);     // keep z < 0
    const planePen = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 6.3);     // keep x < 6.3
    const concrete = (planes) => clayMaterial({ color: 0xf2f0eb, roughness: .82, side: THREE.DoubleSide, clipping: planes });
    const steel = new THREE.MeshStandardMaterial({ color: 0xe9ebef, roughness: .38, metalness: .25, envMapIntensity: 1.1 });
    const steelClip = steel.clone(); steelClip.clippingPlanes = [planeFront]; steelClip.side = THREE.DoubleSide; steelClip.clipShadows = true;

    // penstock
    this.penPath = new Path(new THREE.CatmullRomCurve3([new THREE.Vector3(6.3, 26, -78), new THREE.Vector3(6.3, 14, -46), new THREE.Vector3(6.3, 2.4, -18), new THREE.Vector3(6.3, 0, -6), new THREE.Vector3(6.3, 0, 0)], false, 'centripetal').getPoints(120));
    const pen = new THREE.Mesh(varTube((u, o) => this.penPath.at(u, o), () => 2.05, 140, 32), concrete([planePen]));
    pen.castShadow = pen.receiveShadow = true; S.add(pen);
    // scroll case (spiral)
    const spiral = new THREE.Mesh(varTube((u, o) => { const phi = u * PHI_MAX; return o.set(Math.cos(phi) * spiralR(phi), 0, Math.sin(phi) * spiralR(phi)); }, (u) => spiralT(u * PHI_MAX), 160, 32), concrete([planeTop]));
    spiral.castShadow = spiral.receiveShadow = true; S.add(spiral);
    // stay ring (two discs)
    const stayTop = new THREE.Mesh(ringLathe(2.85, 4.1, .82, 1.0), steel); const stayBot = new THREE.Mesh(ringLathe(2.85, 4.1, -1.0, -.82), steel);
    S.add(stayTop, stayBot); stayBot.receiveShadow = true; outline(stayTop); outline(stayBot);
    // wicket gates
    const wg = new THREE.InstancedMesh(new THREE.BoxGeometry(.08, 1.7, .62), steel, 24);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; q.setFromEuler(new THREE.Euler(0, -a + .9, 0)); m4.compose(new THREE.Vector3(Math.cos(a) * 3.25, 0, Math.sin(a) * 3.25), q, s1); wg.setMatrixAt(i, m4); }
    wg.castShadow = true; S.add(wg);
    // runner
    const runner = new THREE.Group(); this.runner = runner; S.add(runner);
    const crown = new THREE.Mesh(new THREE.LatheGeometry([[0, 1.05], [.75, 1.0], [1.6, .86], [2.45, .58], [2.45, .5], [1.5, .66], [.62, .55], [0, .5]].map(([r, y]) => new THREE.Vector2(r, y)), 96), steel);
    const band = new THREE.Mesh(new THREE.LatheGeometry([[2.45, -.22], [2.3, -.62], [2.0, -1.12], [1.78, -1.42], [1.86, -1.42], [2.08, -1.1], [2.5, -.24]].map(([r, y]) => new THREE.Vector2(r, y)), 96), steelClip);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.4, 40), steel); cone.rotation.x = Math.PI; cone.position.y = -.15;
    runner.add(crown, band, cone); outline(crown, { angle: 20, opacity: .16 });
    const blades = 13; const bg = this.bladeGeo();
    for (let i = 0; i < blades; i++) { const b = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0xe4e7ec, roughness: .35, metalness: .3, side: THREE.DoubleSide, envMapIntensity: 1.1 })); b.rotation.y = i / blades * TAU; b.castShadow = true; runner.add(b); }
    crown.castShadow = band.castShadow = true;
    // draft tube
    this.draftPath = new Path(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0, -5.4, 0), new THREE.Vector3(1.4, -8.4, 0), new THREE.Vector3(6.5, -9.3, 0), new THREE.Vector3(24, -9.3, 0)], false, 'centripetal').getPoints(120));
    const draft = new THREE.Mesh(varTube((u, o) => this.draftPath.at(u, o), (u) => lerp(1.82, 3.1, Math.pow(u, .7)), 120, 32), concrete([planeFront]));
    draft.castShadow = draft.receiveShadow = true; S.add(draft);
    // shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 12.5, 40), steel); shaft.position.y = 6.6; shaft.castShadow = true; runner.add(shaft);
    // turbine pit + generator floor (sectioned)
    // (pit wall and generator floor removed: they cluttered the section without adding meaning)
    // generator: stator
    const statorMat = clayMaterial({ color: 0xeceae5, roughness: .55, side: THREE.DoubleSide, clipping: [planeFront] });
    const stator = new THREE.Mesh(ringLathe(5.75, 7.3, 9.0, 13.0, 144), statorMat); stator.castShadow = stator.receiveShadow = true; S.add(stator); outline(stator, { clipping: [planeFront] });
    const housing = new THREE.Mesh(ringLathe(8.1, 8.35, 8.6, 13.4, 144), statorMat); housing.castShadow = true; S.add(housing); outline(housing, { clipping: [planeFront] });
    const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(.16, 3.8, .5), statorMat, 108);
    for (let i = 0; i < 108; i++) { const a = i / 108 * TAU; q.setFromEuler(new THREE.Euler(0, -a, 0)); m4.compose(new THREE.Vector3(Math.cos(a) * 5.66, 11, Math.sin(a) * 5.66), q, s1); slots.setMatrixAt(i, m4); }
    S.add(slots);
    // rotor
    const rotor = new THREE.Group(); this.rotor = rotor; S.add(rotor);
    const rim = new THREE.Mesh(ringLathe(4.15, 4.7, 9.2, 12.8), steel); rim.castShadow = true; rotor.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 3.8, 40), steel); hub.position.y = 11; rotor.add(hub);
    for (let i = 0; i < 8; i++) { const arm = new THREE.Mesh(new THREE.BoxGeometry(3.3, .5, .35), steel); const a = i / 8 * TAU; arm.position.set(Math.cos(a) * 2.6, 11, Math.sin(a) * 2.6); arm.rotation.y = -a; rotor.add(arm); const arm2 = arm.clone(); arm2.position.y = 9.6; rotor.add(arm2); const arm3 = arm.clone(); arm3.position.y = 12.4; rotor.add(arm3); }
    const POLES = 36;
    const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(.58, 3.3, .82), steel, POLES);
    this.coilMat = new THREE.MeshStandardMaterial({ color: 0xc28a2c, metalness: .75, roughness: .32, emissive: new THREE.Color(0xdaa520), emissiveIntensity: 0, envMapIntensity: 1.2 });
    const coils = new THREE.InstancedMesh(new THREE.BoxGeometry(.5, 2.7, 1.06), this.coilMat, POLES);
    for (let i = 0; i < POLES; i++) { const a = i / POLES * TAU; q.setFromEuler(new THREE.Euler(0, -a, 0)); m4.compose(new THREE.Vector3(Math.cos(a) * 5.15, 11, Math.sin(a) * 5.15), q, s1); poles.setMatrixAt(i, m4); m4.compose(new THREE.Vector3(Math.cos(a) * 5.05, 11, Math.sin(a) * 5.05), q, s1); coils.setMatrixAt(i, m4); }
    rotor.add(poles, coils);
    // upper bracket
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .26; const arm = new THREE.Mesh(new THREE.BoxGeometry(7.4, .7, .7), steel); arm.position.set(Math.cos(a) * 4.6, 13.75, Math.sin(a) * 4.6); arm.rotation.y = -a; arm.castShadow = true; S.add(arm); }
    const brg = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 1.6, 48), steel); brg.position.y = 14.2; brg.castShadow = true; S.add(brg);
    const exc = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.2, 40), steel); exc.position.y = 15.5; S.add(exc);

    // magnetic field lines (animated dashes)
    this.fieldMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uColor: { value: new THREE.Color(0xc4870f) } },
      vertexShader: `attribute float lineDistance; varying float vD; void main(){ vD = lineDistance; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float uTime; uniform float uAmt; uniform vec3 uColor; varying float vD; void main(){ float d = fract(vD*.55 - uTime*.9); float a = smoothstep(0.,.1,d)*(1.-smoothstep(.55,.75,d)); gl_FragColor = vec4(uColor, a*uAmt*.9); }`,
      transparent: true, depthWrite: false,
    });
    const fieldGroup = new THREE.Group(); this.field = fieldGroup; S.add(fieldGroup);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU + .13; const k = 1 + (i % 2) * .3;
      const pts = []; for (let j = 0; j <= 80; j++) { const th = j / 80 * TAU; pts.push(new THREE.Vector3(Math.cos(a) * (6.5 + Math.cos(th) * 1.6 * k), 11 + Math.sin(th) * 3.0 * k, Math.sin(a) * (6.5 + Math.cos(th) * 1.6 * k))); }
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.fieldMat); ln.computeLineDistances(); fieldGroup.add(ln);
    }

    // isolated-phase bus rising out of the generator → energy leaves the frame
    this.busPaths = [];
    const busMat = new THREE.MeshStandardMaterial({ color: 0xe6e3dc, roughness: .6 });
    [-1.2, 0, 1.2].forEach((dx, k) => {
      const pts = [new THREE.Vector3(7.6, 12, dx), new THREE.Vector3(10.5, 12.2, dx), new THREE.Vector3(11.5, 14, dx), new THREE.Vector3(11.5, 30, dx), new THREE.Vector3(11.5, 60, dx)];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .1); const P = new Path(curve.getPoints(80)); this.busPaths.push(P);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, .42, 16, false), busMat); tube.castShadow = true; S.add(tube);
    });
    this.energy = new GlowPoints(90, { color: 0xc98e17, intensity: 1.1, size: 1.1, normal: true }); S.add(this.energy.points);

    // water particles
    const n = mobile ? 2600 : 5200; this.wn = n; const r = rng(9);
    this.wState = new Float32Array(n * 4); for (let i = 0; i < n; i++) { this.wState[i * 4] = r(); this.wState[i * 4 + 1] = r() * 2 - 1; this.wState[i * 4 + 2] = r() * 2 - 1; this.wState[i * 4 + 3] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const c = document.createElement('canvas'); c.width = c.height = 32; const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(16, 16, 13, 0, TAU); cx.fill();
    this.water = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x35558f, size: .27, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, alphaTest: .05 }));
    this.water.frustumCulled = false; S.add(this.water);

    this.buildLabels();
    this.path = cameraPath([
      { t: 0, p: [11, 19, -58], l: [6.3, 5, -24], fov: 46 },
      { t: .16, p: [21, 7, -18], l: [5, .5, -2], fov: 40 },
      // one clean section of the whole unit: water in, runner, shaft, generator
      { t: .34, p: [17, 5, 58], l: [1.5, 3.6, 0], fov: 30 },
      { t: .58, p: [12, 5.5, 53], l: [1, 4.2, 0], fov: 29 },
      { t: .76, p: [8, 13, 33], l: [2, 11, 0], fov: 32 },
      // follow the current up and out
      { t: .9, p: [12, 26, 30], l: [10, 26, 0], fov: 38 },
      { t: 1, p: [13, 44, 24], l: [11.5, 54, 0], fov: 46 },
    ]);
  }

  bladeGeo() {
    const U = 18, V = 10, pos = [], idx = [];
    for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
      const u = i / U, v = j / V;
      const ri = 2.42, yi = lerp(.55, -.24, v);
      const ro = lerp(.7, 1.8, v), yo = lerp(.5, -1.38, v);
      const bulge = Math.sin(u * Math.PI) * .18;
      const r = lerp(ri, ro, Math.pow(u, 1.15)) + bulge * (1 - v); const y = lerp(yi, yo, Math.pow(u, 1.4));
      const th = -(Math.pow(u, 1.25) * 1.05 + u * v * .55);
      pos.push(Math.cos(th) * r, y, Math.sin(th) * r);
    }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  buildLabels() {
    const L = this.ctx.labels, k = this.key;
    this.rpmLabel = L.add(k, { pos: new THREE.Vector3(0, -1.4, 2.0), title: 'Runner', sub: '0 rpm', range: [.4, .72], side: 'left' });
  }

  waterPos(s, a, b, c, out) {
    const SP = .26;
    if (s < SP) { const u = s / SP; this.penPath.at(u, out); out.x += a * 1.55; out.y += b * 1.55; return out; }
    const phiE = .3 + c * 5.3, spEnd = SP + .36 * (phiE / PHI_MAX);
    if (s < spEnd) {
      const phi = (s - SP) / (spEnd - SP) * phiE; const r = spiralR(phi) + a * spiralT(phi) * .72, y = b * spiralT(phi) * .72;
      return out.set(Math.cos(phi) * r, y, Math.sin(phi) * r);
    }
    const inEnd = spEnd + .08;
    if (s < inEnd) {
      const u = (s - spEnd) / .08; const phi = phiE + u * 1.1; const r0 = spiralR(phiE) - spiralT(phiE) * .6;
      const r = lerp(Math.max(r0, 3.4), 2.0, u), y = b * .55 * (1 - u) - u * .2; return out.set(Math.cos(phi) * r, y, Math.sin(phi) * r);
    }
    const u = (s - inEnd) / (1 - inEnd);
    if (u < .45) {
      const v = u / .45; const phi = phiE + 1.1 + v * 3.2 * (1 - v * .4); const r = lerp(1.9, 1.15, v) * (.35 + .65 * Math.abs(a));
      return out.set(Math.cos(phi) * r, lerp(-.2, -5.4, v), Math.sin(phi) * r);
    }
    const v = (u - .45) / .55; this.draftPath.at(.22 + v * .78, out); const rad = lerp(1.2, 2.6, v);
    out.z += a * rad; out.y += b * rad * .8; return out;
  }

  update(t, dt, time) {
    const cam = this.camera;
    const o = this.path(t, cam); this.target.copy(o.target); this.parallax(this.target, .02);
    // portrait screens: pull back so the whole unit fits the narrow frame
    if (this.ctx.mobile && this.w < this.h) { cam.position.sub(this.target).multiplyScalar(1.6).add(this.target); cam.lookAt(this.target); }
    // spin-up: water arrives, runner accelerates, field excites
    const spin = smooth(.22, .58, t); this.omega = lerp(.25, 12.6, spin);
    this.angle = (this.angle || 0) + this.omega * dt;
    this.runner.rotation.y = -this.angle; this.rotor.rotation.y = -this.angle;
    const rpm = Math.round(spin * 120); if (rpm !== this._rpm) { this._rpm = rpm; this.rpmLabel.el.querySelector('span').textContent = `${rpm} rpm`; }
    const excite = smooth(.55, .74, t);
    this.coilMat.emissiveIntensity = excite * (2.8 + Math.sin(time * 9) * .25);
    this.fieldMat.uniforms.uAmt.value = excite * (1 - smooth(.94, 1, t) * .5); this.fieldMat.uniforms.uTime.value = time;
    this.bloom.strength = .25 + excite * .4;
    // water
    const pa = this.water.geometry.attributes.position.array, st = this.wState, v = this.v; const speed = .055 + spin * .03;
    for (let i = 0; i < this.wn; i++) {
      let s = st[i * 4] + dt * speed * (.8 + st[i * 4 + 3] * .4); if (s > 1) s -= 1; st[i * 4] = s;
      this.waterPos(s, st[i * 4 + 1], st[i * 4 + 2], st[i * 4 + 3], v); pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z;
    }
    this.water.geometry.attributes.position.needsUpdate = true;
    // energy pulses rising up the bus
    const E = this.energy, ea = smooth(.66, .8, t); let k = 0;
    for (let b = 0; b < 3; b++) for (let i = 0; i < 30; i++, k++) {
      const s = ((time * .16 + i / 30 + b * .11) % 1); this.busPaths[b].at(s, v);
      E.set(k, v, 1.1 + (i % 5 === 0 ? 1.4 : 0), ea * (1 - smooth(.85, 1, s)) * (i % 5 === 0 ? 1 : .45));
    }
    E.commit(); E.setScale(this.h * this.ctx.dpr, cam.fov);
    this.setFrame(lerp(0, .16, smooth(.2, .32, t)) * (1 - smooth(.88, 1, t)), .12);
  }
}
