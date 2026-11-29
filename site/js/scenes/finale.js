import * as THREE from 'three';
import { clamp, lerp, smooth, ease, monotone } from '../util.js';

/** The Gridline page hero's opening camera pose. Shared so the film's last frame and the hero are the same image. */
export function heroPose(T, mobile) {
  const a = -.75, R = mobile ? 3600 : 3000, h = mobile ? 2700 : 2100;
  return { p: [T.x - 300 + Math.cos(a) * R, T.y + h, T.z + 400 + Math.sin(a) * R], l: [T.x - 150, T.y, T.z + 300] };
}
// scan sweep shared with the hero: radius grows at 520/s and wraps every 6400 (the last 800 is fully revealed)
export const SCAN_SPEED = 520, SCAN_WRAP = 6400;

/**
 * Finale: the site becomes a node again. Reuses the grid scene (same world, same camera) in map mode:
 * starts top-down on Node 07 (match-cut from the campus seen from above), rises while the scan reveals
 * the network, and lands on the exact opening pose of the Gridline page hero.
 */
export class FinaleScene {
  constructor(grid, ctx) {
    this.g = grid; this.ctx = ctx; this.key = 'finale'; this.mode = 'wire';
    this.scene = grid.scene; this.camera = grid.camera;
    this.bloom = { ...grid.bloom }; this.grade = grid.grade;
    const T = grid.targetNode;
    const keys = [
      { t: 0, p: [T.x, T.y + 640, T.z + 85], l: [T.x, T.y, T.z] },
      { t: .4, p: [T.x + 40, T.y + 760, T.z + 60], l: [T.x, T.y, T.z] },
      { t: .72, p: [T.x + 1000, T.y + 1500, T.z - 700], l: [T.x - 60, T.y, T.z + 120] },
      { t: 1, ...heroPose(T, ctx.mobile) }, // = Gridline hero opening pose (same formula as js/gridline.js)
    ];
    this.P = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.p)), false, 'centripetal');
    this.L = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.l)), false, 'centripetal');
    this.S = monotone(keys.map(k => k.t), keys.map((k, i) => i / (keys.length - 1)), { easeOut: true });
    this.look = new THREE.Vector3();
    ctx.labels.add('finale', { pos: T.clone().add(new THREE.Vector3(0, 30, 0)), title: 'Site 01', sub: 'Node 07 · 18 MW', range: [.42, .88], side: 'right', cls: 'big' });
    this.hold = 0;
  }
  resize() {}
  update(t, dt, time) {
    const g = this.g; g._dt = dt; g.noFrame = true;
    g.update(.76, dt, time);           // map state: network revealed, line energized, rings pulsing
    g.noFrame = false;
    const cam = this.camera, s = clamp(this.S(t));
    this.P.getPoint(s, cam.position); this.L.getPoint(s, this.look); cam.lookAt(this.look);
    g.setFov(lerp(40, 36, smooth(.4, 1, t)));
    g.parallax(this.look, .01 * smooth(.6, 1, t));
    // reveal sweep during the rise; once landed, keep sweeping exactly like the hero (and hand the phase over on "Explore Gridline")
    if (t >= .999) this.hold += dt; else this.hold = 0;
    g.scan.radius.value = this.hold > 0 ? (5600 + this.hold * SCAN_SPEED) % SCAN_WRAP : ease.out(smooth(.3, 1, t)) * 5600;
    g.scan.amt.value = lerp(1, .3, smooth(.7, 1, t));
    g.fogU.value = .00014; g.scene.fog.density = .00014; g.sky.position.copy(cam.position);
    g._dt = dt; g.setFrame(.2 * smooth(.45, .95, t), -.08);
  }
}
