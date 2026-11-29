import * as THREE from 'three';
import { smooth } from './util.js';

const v = new THREE.Vector3();

/** HTML callouts anchored to 3D points. */
export class Labels {
  constructor(root) { this.root = root; this.items = []; }
  add(sceneKey, { pos, title, sub = '', range = [0, 1], side = 'right', cls = '' }) {
    const el = document.createElement('div');
    el.className = `lbl ${side === 'left' ? 'left' : ''} ${cls}`;
    el.innerHTML = `<i class="pin"></i><i class="lead"></i><div class="txt"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    this.root.appendChild(el);
    const item = { sceneKey, pos, range, el, op: -1, x: 0, y: 0, setTitle: (t) => { el.querySelector('b').innerHTML = t; } };
    this.items.push(item); return item;
  }
  /** active: Map sceneKey -> {camera, t, weight, w, h} */
  update(active) {
    for (const it of this.items) {
      const a = active.get(it.sceneKey);
      let op = 0;
      if (a) {
        const [t0, t1] = it.range; const fade = Math.min(.035, (t1 - t0) * .25);
        op = smooth(t0, t0 + fade, a.t) * (1 - smooth(t1 - fade, t1, a.t)) * a.weight;
        if (op > .002) {
          const p = typeof it.pos === 'function' ? it.pos(v) : v.copy(it.pos);
          p.project(a.camera);
          if (p.z > 1 || p.z < -1) op = 0;
          else {
            const x = (p.x * .5 + .5) * a.w, y = (-p.y * .5 + .5) * a.h;
            if (Math.abs(x - it.x) > .3 || Math.abs(y - it.y) > .3) { it.x = x; it.y = y; it.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; }
          }
        }
      }
      op = Math.round(op * 100) / 100;
      if (op !== it.op) { it.op = op; it.el.style.opacity = op; it.el.style.visibility = op > 0 ? 'visible' : 'hidden'; }
    }
  }
}
