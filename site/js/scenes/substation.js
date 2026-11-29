import * as THREE from 'three';
import { StoryScene } from './base.js';
import { PAL, clamp, lerp, smooth, rng, catenary, cameraPath, ease } from '../util.js';
import { clayMaterial, Path, GlowPoints, outline, PulseRings, mergeStatic } from '../fx.js';

function bushingGeo(h, r, sheds) {
  const p = [[0, 0], [r * 1.6, 0], [r * 1.6, h * .12], [r, h * .14]];
  for (let i = 0; i < sheds; i++) { const y = h * .16 + i * (h * .74 / sheds); p.push([r, y], [r * 1.9, y + h * .74 / sheds * .3], [r, y + h * .74 / sheds * .62]); }
  p.push([r, h * .92], [r * 1.3, h * .93], [r * 1.3, h], [0, h]);
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 28);
}

export class SubstationScene extends StoryScene {
  constructor(ctx) {
    super(ctx, { mode: 'focus', fov: 38, near: .3, far: 1200 });
    this.key = 'sub';
    this.bloom = { strength: .2, radius: .45, threshold: 1.6 };
    this.v = new THREE.Vector3();
  }

  build() {
    const S = this.scene; const mobile = this.ctx.mobile;
    S.background = PAL.paper.clone(); S.fog = new THREE.Fog(PAL.paper.clone(), 220, 900); S.environment = this.ctx.envFocus; S.environmentIntensity = .34;
    S.add(new THREE.HemisphereLight(0xffffff, 0xcfc8ba, .6));
    const key = new THREE.DirectionalLight(0xfff7ec, 3.3); key.position.set(-40, 70, 45); key.castShadow = true;
    const sc = key.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 60; sc.bottom = -60; sc.far = 250; key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); key.shadow.bias = -.0003; key.shadow.normalBias = .05;
    S.add(key); const fill = new THREE.DirectionalLight(0xe6edff, .6); fill.position.set(50, 20, -40); S.add(fill);

    const clay = clayMaterial({ color: 0xf2f0eb, roughness: .8 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xe6e6e3, roughness: .5, metalness: .15, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const porcelain = new THREE.MeshStandardMaterial({ color: 0xf4f3ef, roughness: .25, metalness: 0 });
    const add = (m, x, y, z, cast = true) => { m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; S.add(m); outline(m, { opacity: m.geometry.type === 'LatheGeometry' ? .1 : .24, angle: m.geometry.type === 'LatheGeometry' ? 50 : 30 }); return m; };

    // ground + gravel pad
    const floor = new THREE.Mesh(new THREE.CircleGeometry(700, 64), new THREE.ShadowMaterial({ opacity: .18, color: 0x0f193c })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    const padMat = clayMaterial({ color: 0xe9e6df, roughness: .95 });
    padMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvXZ = (modelMatrix*vec4(transformed,1.)).xz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ; float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5); }').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n float g = h21(floor(vXZ*6.)); gl_FragColor.rgb *= .965 + g*.05;'); };
    const pad = new THREE.Mesh(new THREE.BoxGeometry(96, .3, 58), padMat); add(pad, 6, .15, 0, false);
    // fence
    const posts = []; const fx0 = -42, fx1 = 54, fz0 = -29, fz1 = 29;
    for (let x = fx0; x <= fx1; x += 4) posts.push([x, fz0], [x, fz1]); for (let z = fz0 + 4; z < fz1; z += 4) posts.push([fx0, z], [fx1, z]);
    const postM = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .06, 2.6, 6), steel, posts.length); const m4 = new THREE.Matrix4();
    posts.forEach(([x, z], i) => { m4.makeTranslation(x, 1.3, z); postM.setMatrixAt(i, m4); }); postM.castShadow = true; S.add(postM);
    const railMat = new THREE.LineBasicMaterial({ color: 0x0f193c, transparent: true, opacity: .35 });
    for (const y of [2.55, 1.2]) { const g = new THREE.BufferGeometry().setFromPoints([[fx0, fz0], [fx1, fz0], [fx1, fz1], [fx0, fz1], [fx0, fz0]].map(([x, z]) => new THREE.Vector3(x, y, z))); S.add(new THREE.Line(g, railMat)); }

    // transformer
    add(new THREE.Mesh(new THREE.BoxGeometry(11, .8, 8), clay), 0, .7, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(8.4, 6, 5.2), steel), 0, 4.1, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(8.8, .35, 5.6), steel), 0, 7.2, 0);
    const fin = new THREE.BoxGeometry(.1, 4.6, 1.7);
    for (const zs of [-1, 1]) for (let i = 0; i < 14; i++) add(new THREE.Mesh(fin, steel), -3.6 + i * .55, 3.9, zs * 3.55);
    for (const zs of [-1, 1]) { add(new THREE.Mesh(new THREE.BoxGeometry(8, .25, .25), steel), 0, 6.3, zs * 3.0); add(new THREE.Mesh(new THREE.BoxGeometry(8, .25, .25), steel), 0, 1.7, zs * 3.0); }
    const cons = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, 5.6, 32), steel); cons.rotation.z = Math.PI / 2; add(cons, -.5, 9.1, -2.0);
    add(new THREE.Mesh(new THREE.BoxGeometry(.25, 1.6, .25), steel), -2.6, 8.2, -2.0); add(new THREE.Mesh(new THREE.BoxGeometry(.25, 1.6, .25), steel), 1.6, 8.2, -2.0);
    // fans
    for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .3, 24), steel); f.rotation.x = Math.PI / 2; add(f, -2.6 + i * 2.6, 1.1, 4.5); }
    // bushings
    const hvG = bushingGeo(4.6, .2, 11), lvG = bushingGeo(2.0, .17, 5);
    this.hvTop = []; this.lvTop = [];
    [-1.6, 0, 1.6].forEach((z) => { const b = add(new THREE.Mesh(hvG, porcelain), -2.7, 7.35, z); b.rotation.z = .12; this.hvTop.push(new THREE.Vector3(-2.7 - .55, 7.35 + 4.55, z)); });
    [-1.6, 0, 1.6].forEach((z) => { add(new THREE.Mesh(lvG, porcelain), 2.9, 7.35, z); this.lvTop.push(new THREE.Vector3(2.9, 7.35 + 2.0, z)); });

    // HV dead-end gantry
    const col = new THREE.BoxGeometry(.7, 19, .7);
    for (const z of [-7, 7]) { add(new THREE.Mesh(col, clay), -34, 9.5, z); add(new THREE.Mesh(new THREE.BoxGeometry(.5, 19.6, .5), clay), -34, 9.5, z).rotation.z = .1; }
    add(new THREE.Mesh(new THREE.BoxGeometry(1, 1.1, 16), clay), -34, 18.5, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(.4, .4, 16), clay), -34, 16.6, 0);
    // HV equipment on post insulators: disconnect, breaker, CT
    const postInsG = bushingGeo(3.4, .16, 7);
    const stand = (x, z, h) => { add(new THREE.Mesh(new THREE.BoxGeometry(.6, h, .6), clay), x, h / 2, z); const ins = add(new THREE.Mesh(postInsG, porcelain), x, h, z); return h + 3.4; };
    this.hvPaths = [];
    [-1.6, 0, 1.6].forEach((dz, i) => {
      const z = dz * 3.2;
      const yD = stand(-26, z, 3.4); const yB = stand(-17, z, 3.0); add(new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, 2.4, 20), steel), -17, yB + 1.2, z);
      const yC = stand(-10, z, 3.6);
      add(new THREE.Mesh(new THREE.BoxGeometry(2.2, .18, .18), steel), -26 + 1.1, yD + .1, z);
      const far = new THREE.Vector3(-260, 34, z * 1.8 + 6), gant = new THREE.Vector3(-34, 15.4, z * 1.4);
      const pts = [...catenary(far, gant, 12, 30), ...catenary(gant, new THREE.Vector3(-26, yD + .2, z), 1.2, 8).slice(1), new THREE.Vector3(-17, yB + 2.4, z), ...catenary(new THREE.Vector3(-17, yB + 2.4, z), new THREE.Vector3(-10, yC + .2, z), .4, 6).slice(1), ...catenary(new THREE.Vector3(-10, yC + .2, z), this.hvTop[i], 1.0, 10).slice(1), new THREE.Vector3(-1.5, 5.4, dz)];
      this.hvPaths.push(new Path(pts));
    });
    // conductors (draw as thin tubes)
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x6d7790, roughness: .5, metalness: .3 });
    for (const P of this.hvPaths) { const c = new THREE.CatmullRomCurve3(P.pts.slice(0, -1)); const m = new THREE.Mesh(new THREE.TubeGeometry(c, 160, .08, 6), wireMat); m.castShadow = true; S.add(m); }
    // incoming HV towers far left (implied)
    for (const x of [-140, -260]) { add(new THREE.Mesh(new THREE.BoxGeometry(1.2, x === -140 ? 30 : 36, 1.2), clay), x, (x === -140 ? 30 : 36) / 2, 6); add(new THREE.Mesh(new THREE.BoxGeometry(1, .8, 14), clay), x, x === -140 ? 28 : 34, 6); }

    // LV: cable bus → switchgear → riser → feeder
    const sg = add(new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 3.4), steel), 18, 1.8 + .3, -8);
    for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.BoxGeometry(.05, 3.0, 2.8), clay), 12.3 + i * 2, 2.1, -6.28, false);
    add(new THREE.Mesh(new THREE.BoxGeometry(12.6, .25, 4), clay), 18, 4.05, -8);
    add(new THREE.Mesh(new THREE.BoxGeometry(9, 4.2, 6), clay), -8, 2.4, 18); add(new THREE.Mesh(new THREE.BoxGeometry(9.6, .4, 6.6), clay), -8, 4.7, 18);
    const riserX = 40; add(new THREE.Mesh(new THREE.CylinderGeometry(.35, .45, 14, 12), clay), riserX, 7, -8); add(new THREE.Mesh(new THREE.BoxGeometry(.4, .4, 5), clay), riserX, 13.2, -8);
    const busDuct = add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 9.5), steel), 2.9, 9.8, -4.2 + 0);
    busDuct.rotation.x = 0; add(new THREE.Mesh(new THREE.BoxGeometry(15, 1, 1), steel), 10, 9.8, -8.6);
    add(new THREE.Mesh(new THREE.BoxGeometry(1, 6, 1), steel), 17.5, 6.8, -8.6);
    this.lvPaths = [];
    [-1.6, 0, 1.6].forEach((dz, i) => {
      const a = this.lvTop[i];
      const pts = [new THREE.Vector3(1.5, 5.4, dz), a.clone(), new THREE.Vector3(2.9, 9.8, dz - 2), new THREE.Vector3(2.9, 9.8, -8.6), new THREE.Vector3(17.5, 9.8, -8.6), new THREE.Vector3(17.5, 4, -8.6), new THREE.Vector3(24, 3.9, -8), new THREE.Vector3(riserX, 1, -8 + dz * .9), new THREE.Vector3(riserX, 13.1, -8 + dz * 1.4)];
      const far = new THREE.Vector3(360, 9, -70 + dz * 1.4);
      pts.push(...catenary(new THREE.Vector3(riserX, 13.1, -8 + dz * 1.4), new THREE.Vector3(110, 12, -24 + dz * 1.4), 2.5, 16).slice(1), ...catenary(new THREE.Vector3(110, 12, -24 + dz * 1.4), new THREE.Vector3(190, 11, -42 + dz * 1.4), 2.5, 16).slice(1), ...catenary(new THREE.Vector3(190, 11, -42 + dz * 1.4), far, 3, 16).slice(1));
      this.lvPaths.push(new Path(pts));
      const wire = pts.slice(pts.findIndex(p => p.x === riserX && p.y > 13));
      S.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire), 200, .05, 5), wireMat));
    });
    for (const [x, z] of [[110, -24], [190, -42], [270, -58]]) { add(new THREE.Mesh(new THREE.CylinderGeometry(.3, .4, 13, 10), clay), x, 6.5, z); add(new THREE.Mesh(new THREE.BoxGeometry(.4, .35, 5), clay), x, 12.2, z).rotation.y = .2; }
    // lightning masts
    for (const [x, z] of [[-40, -27], [52, 27], [-40, 27], [52, -27]]) add(new THREE.Mesh(new THREE.CylinderGeometry(.12, .3, 24, 8), clay), x, 12, z);

    // energy pulses
    this.HV = { n: 5, tr: 9 }; this.LV = { n: 14, tr: 5 };
    this.hvGlow = new GlowPoints(3 * this.HV.n * this.HV.tr, { color: 0xc98e17, intensity: 1.05, size: 2.2, normal: true });
    this.lvGlow = new GlowPoints(3 * this.LV.n * this.LV.tr, { color: 0xc98e17, intensity: 1.05, size: 1.0, normal: true });
    S.add(this.hvGlow.points, this.lvGlow.points);
    // headroom rings on the pad around the transformer — the node from the map, at ground level
    this.rings = new PulseRings({ center: new THREE.Vector3(0, .34, 0), minR: 6, maxR: 30, count: 3, color: 0xc0860f, width: .01, speed: .22, opacity: .85, staticR: 7.5 });
    this.rings.group.userData.dynamic = true; S.add(this.rings.group);
    this.merged = mergeStatic(S);

    this.buildLabels();
    this.path = cameraPath([
      { t: 0, p: [-2, 150, 40], l: [0, 0, 0], fov: 38 },
      { t: .18, p: [-50, 52, 66], l: [-6, 4, 0], fov: 38 },
      { t: .42, p: [-34, 19, 40], l: [-8, 6, 0], fov: 38 },
      { t: .62, p: [6, 19, 38], l: [1, 5.5, -2], fov: 38 },
      { t: .76, p: [24, 16, 22], l: [42, 12.5, -9], fov: 40 },
      { t: 1, p: [34, 14.5, 4], l: [56, 12.8, -12], fov: 46 },
    ]);
    // "become the energy": one pulse leaves on the 34.5 kV feeder and the camera dives into it
    this.heroPath = new Path(catenary(new THREE.Vector3(40, 13.1, -8), new THREE.Vector3(110, 12, -24), 2.5, 40));
    this.hero = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 }, uHeat: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform float uA, uHeat; varying vec2 vUv;
        void main(){ float d = length(vUv-.5)*2.; float a = pow(clamp(1.-d,0.,1.), 1.6);
          vec3 c = mix(vec3(.86,.6,.12), vec3(1.,.95,.78), smoothstep(.35,1.,a) * (.6 + .4*uHeat));
          gl_FragColor = vec4(c, clamp(a*1.6,0.,1.)*uA); }`,
      transparent: true, depthWrite: false,
    }));
    this.hero.renderOrder = 10; this.hero.userData.dynamic = true; S.add(this.hero);
    this.followP = new THREE.Vector3(); this.followL = new THREE.Vector3(); this.hp = new THREE.Vector3(); this.hd = new THREE.Vector3();
  }

  beforeRender(r) { this.staticShadows(r); }

  buildLabels() {
    const L = this.ctx.labels, k = this.key;
    L.add(k, { pos: new THREE.Vector3(-1, 12.5, 0), title: '345 → 34.5 kV', range: [.28, .72], side: 'left', cls: 'big' });
  }

  update(t, dt, time) {
    const cam = this.camera; const o = this.path(t, cam); this.target.copy(o.target);
    // hand the camera to the hero pulse and fly into it
    const fw = smooth(.7, .84, t), dive = ease.inOut(smooth(.74, 1, t));
    const sh = .02 + smooth(.68, 1, t) * .5; this.heroPath.at(sh, this.hp); this.heroPath.at(Math.min(1, sh + .02), this.hd); this.hd.sub(this.hp).normalize();
    if (fw > 0) {
      const dist = lerp(15, .7, dive), up = lerp(4.5, .1, dive), sideOff = lerp(3.5, 0, dive);
      this.followP.copy(this.hp).addScaledVector(this.hd, -dist); this.followP.y += up; this.followP.x += this.hd.z * sideOff; this.followP.z -= this.hd.x * sideOff;
      this.followL.copy(this.hp).addScaledVector(this.hd, 1.5);
      cam.position.lerp(this.followP, fw); this.target.lerp(this.followL, fw); cam.lookAt(this.target);
      this.setFov(lerp(cam.fov, lerp(46, 64, dive), fw));
    }
    this.parallax(this.target, .02 * (1 - fw));
    const H0 = this.hero; H0.visible = t > .62; H0.position.copy(this.hp); H0.quaternion.copy(cam.quaternion);
    H0.scale.setScalar(lerp(1.9, 3.4, dive)); H0.material.uniforms.uA.value = smooth(.64, .74, t); H0.material.uniforms.uHeat.value = dive;
    const on = smooth(.04, .16, t);
    const H = this.hvGlow, hv = this.HV; let k = 0;
    for (let i = 0; i < 3; i++) for (let j = 0; j < hv.n; j++) for (let q = 0; q < hv.tr; q++, k++) {
      const s = ((time * .07 + j / hv.n + i * .05) % 1) - q * .0016; this.hvPaths[i].at(Math.max(0, s), this.v);
      H.set(k, this.v, 1.9 - q * .14, on * (1 - smooth(.9, 1, s)) * Math.pow(1 - q / hv.tr, 1.4) * (s > 0 ? 1 : 0));
    }
    H.commit(); H.setScale(this.h * this.ctx.dpr, cam.fov);
    const Lw = this.lvGlow, lv = this.LV; k = 0; const lvOn = smooth(.2, .4, t);
    for (let i = 0; i < 3; i++) for (let j = 0; j < lv.n; j++) for (let q = 0; q < lv.tr; q++, k++) {
      const s = ((time * .05 + j / lv.n + i * .015) % 1) - q * .0012; this.lvPaths[i].at(Math.max(0, s), this.v);
      Lw.set(k, this.v, 1.1 - q * .12, lvOn * smooth(0, .02, s) * (1 - smooth(.95, 1, s)) * (1 - q / lv.tr));
    }
    Lw.commit(); Lw.setScale(this.h * this.ctx.dpr, cam.fov);
    this.rings.update(time, smooth(.22, .4, t) * (1 - smooth(.85, .95, t)));
    this.setFrame(lerp(0, -.2, smooth(.12, .24, t)) * (1 - smooth(.76, .9, t)), .12);
  }
}
