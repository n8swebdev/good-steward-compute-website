import * as THREE from 'three';

export const PAL = {
  navyDeep: new THREE.Color('#080f24'),
  navy: new THREE.Color('#0f193c'),
  navyMid: new THREE.Color('#162040'),
  gold: new THREE.Color('#daa520'),
  goldLight: new THREE.Color('#e8b84b'),
  goldDim: new THREE.Color('#9a7215'),
  cream: new THREE.Color('#f5f0e8'),
  slate: new THREE.Color('#8a9ab5'),
  paper: new THREE.Color('#f3f1ec'),
  clay: new THREE.Color('#efede8'),
};

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invlerp = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = invlerp(a, b, x); return t * t * (3 - 2 * t); };
export const ease = {
  inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
  expoInOut: t => t === 0 ? 0 : t === 1 ? 1 : t < .5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  sine: t => -(Math.cos(Math.PI * t) - 1) / 2,
};
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

// deterministic RNG
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---- 2D simplex noise (JS) ----
const grad3 = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
export function makeNoise2D(seed = 7) {
  const r = rng(seed); const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const perm = new Uint8Array(512); for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const F2 = .5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return function (xin, yin) {
    const s = (xin + yin) * F2; const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2; const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255; let n = 0;
    let t0 = .5 - x0 * x0 - y0 * y0; if (t0 > 0) { const g = grad3[perm[ii + perm[jj]] & 7]; t0 *= t0; n += t0 * t0 * (g[0] * x0 + g[1] * y0); }
    let t1 = .5 - x1 * x1 - y1 * y1; if (t1 > 0) { const g = grad3[perm[ii + i1 + perm[jj + j1]] & 7]; t1 *= t1; n += t1 * t1 * (g[0] * x1 + g[1] * y1); }
    let t2 = .5 - x2 * x2 - y2 * y2; if (t2 > 0) { const g = grad3[perm[ii + 1 + perm[jj + 1]] & 7]; t2 *= t2; n += t2 * t2 * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
}
export function fbm(noise, x, y, oct = 5, lac = 2, gain = .5) {
  let a = 1, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); n += a; a *= gain; f *= lac; }
  return s / n;
}

// ---- smooth monotone curve through (x, y) knots (Fritsch–Carlson) ----
export function monotone(xs, ys, { easeIn = false, easeOut = false } = {}) {
  const n = xs.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = easeIn ? 0 : d[0]; m[n - 1] = easeOut ? 0 : d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return (x) => {
    if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let i = 1; while (x > xs[i]) i++;
    const x0 = xs[i - 1], h = xs[i] - x0, u = (x - x0) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i - 1] + (u3 - 2 * u2 + u) * h * m[i - 1] + (-2 * u3 + 3 * u2) * ys[i] + (u3 - u2) * h * m[i];
  };
}

// ---- camera keyframe path ----
// keys: [{t, p:[x,y,z], l:[x,y,z], fov}]  → returns fn(t, camera)
// Speed flows continuously through keyframes (no stop at each one); only the very start eases in.
export function cameraPath(keys, { easeIn = false, easeOut = false } = {}) {
  const P = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.p)), false, 'centripetal');
  const L = new THREE.CatmullRomCurve3(keys.map(k => new THREE.Vector3(...k.l)), false, 'centripetal');
  const n = keys.length - 1; const tmp = new THREE.Vector3();
  const S = monotone(keys.map(k => k.t), keys.map((k, i) => i / n), { easeIn, easeOut });
  const F = monotone(keys.map(k => k.t), keys.map(k => k.fov ?? 40));
  return function (t, cam, out = {}) {
    t = clamp(t); const s = clamp(S(t));
    P.getPoint(s, cam.position); L.getPoint(s, tmp);
    out.target = (out.target || new THREE.Vector3()).copy(tmp);
    const fov = F(t);
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.lookAt(tmp);
    return out;
  };
}

// catenary between two points (sag in world units), n segments → array of Vector3
export function catenary(a, b, sag, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const v = new THREE.Vector3().lerpVectors(a, b, t);
    v.y -= sag * 4 * t * (1 - t); out.push(v);
  }
  return out;
}

// Soft round sprite texture for glows
let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.18, 'rgba(255,255,255,.85)'); gr.addColorStop(.42, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c); return _glow;
}

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
