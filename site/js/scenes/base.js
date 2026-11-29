import * as THREE from 'three';

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();

export class StoryScene {
  constructor(ctx, { mode = 'focus', fov = 40, near = .1, far = 3000 } = {}) {
    this.ctx = ctx; this.mode = mode;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(fov, 1, near, far);
    this.frameX = 0; this.frameY = 0; this.w = 1; this.h = 1;
    this.bloom = { strength: .35, radius: .55, threshold: 1 };
    this.grade = { vignette: .25, ca: 0, exposure: 1 };
    this.target = new THREE.Vector3();
  }
  resize(w, h) { this.w = w; this.h = h; this.camera.aspect = w / h; this.applyView(); }
  applyView() {
    if (Math.abs(this.frameX) > 1e-4 || Math.abs(this.frameY) > 1e-4) this.camera.setViewOffset(this.w, this.h, -this.frameX * this.w, this.frameY * this.h, this.w, this.h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  /** Shift the subject on screen (fractions of the viewport). Mobile gets vertical framing instead. */
  setFrame(x, yMobile = .1) {
    const mobile = this.ctx.mobile;
    let fx = mobile ? 0 : x, fy = mobile ? yMobile : 0;
    // ease framing shifts so text arriving never yanks the picture sideways
    if (!this.ctx.still && this._dt !== undefined) { const k = 1 - Math.exp(-1.6 * this._dt); fx = this.frameX + (fx - this.frameX) * k; fy = this.frameY + (fy - this.frameY) * k; }
    if (Math.abs(fx - this.frameX) > 1e-5 || Math.abs(fy - this.frameY) > 1e-5) { this.frameX = fx; this.frameY = fy; this.applyView(); }
  }
  setFov(f) { if (Math.abs(this.camera.fov - f) > 1e-3) { this.camera.fov = f; this.camera.updateProjectionMatrix(); } }
  /** Pointer parallax around the current look target. */
  parallax(target, amount) {
    const p = this.ctx.pointer; if (!amount) return;
    const cam = this.camera; const d = cam.position.distanceTo(target);
    _f.subVectors(target, cam.position).normalize(); _r.crossVectors(_f, cam.up).normalize(); _u.crossVectors(_r, _f);
    cam.position.addScaledVector(_r, p.x * amount * d).addScaledVector(_u, -p.y * amount * d * .6);
    cam.lookAt(target);
  }
  get isFocus() { return this.mode === 'focus'; }
  /** Scenes with a static sun and static geometry render their shadow map a couple of times, then reuse it. */
  staticShadows(r) { r.shadowMap.autoUpdate = false; if ((this.shadowDirty ?? 3) > 0) { r.shadowMap.needsUpdate = true; this.shadowDirty = (this.shadowDirty ?? 3) - 1; } }
}
