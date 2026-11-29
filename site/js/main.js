import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clamp, lerp, smooth, damp, nextFrame } from './util.js';
import { Post } from './post.js';
import { Labels } from './labels.js';
import { Ambient } from './audio.js';
import { Cadence } from './typer.js';
import { SourceScene } from './scenes/source.js';
import { TurbineScene } from './scenes/turbine.js';
import { GridScene } from './scenes/grid.js';
import { SubstationScene } from './scenes/substation.js';
import { SiteScene } from './scenes/site.js';
import { FinaleScene } from './scenes/finale.js';
import { TunnelScene } from './scenes/tunnel.js';

/* ------------------------------------------------------------------ story map */
const SPANS = { source: [0, .24], turbine: [.21, .40], grid: [.37, .66], sub: [.63, .785], tunnel: [.77, .815], site: [.80, .95], finale: [.92, 1] };
const TRANS = [
  { a: 'source', b: 'turbine', r: [.21, .24], type: 0, c: [.5, .5], cue: 'dive' },
  { a: 'turbine', b: 'grid', r: [.37, .40], type: 1, c: [.62, .78], cue: 'burn' },
  { a: 'grid', b: 'sub', r: [.63, .66], type: 1, c: [.5, .5], cue: 'burn' },
  // the two heavy worlds never overlap: substation → inside the current (one shader) → field
  { a: 'sub', b: 'tunnel', r: [.77, .785], type: 3, c: [.5, .5], cue: 'bloom' },
  { a: 'tunnel', b: 'site', r: [.80, .815], type: 3, c: [.5, .5] },
  { a: 'site', b: 'finale', r: [.92, .95], type: 1, c: [.5, .5], cue: 'burn' },
];
const MODE_NAME = { focus: 'Focus', wire: 'Wireframe', real: 'Real' };
// autoplay pacing: [seconds, progress]. ~79 s total; every headline gets 5–8 s on screen.
const TL = [[0, 0], [3, .03], [10, .13], [17, .21], [19.5, .24], [28.5, .37], [31, .40], [45, .515], [55, .63], [57.5, .66], [65, .77], [65.9, .785], [66.55, .80], [67.8, .815], [78.3, .90], [80.1, .92], [82.6, .95], [88.6, .98], [91.6, 1]];
const TL_END = TL[TL.length - 1][0];
// monotone cubic (Fritsch–Carlson) so speed eases between chapters instead of stepping
const TLm = (() => {
  const n = TL.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((TL[i + 1][1] - TL[i][1]) / (TL[i + 1][0] - TL[i][0]));
  m[0] = 0; m[n - 1] = d[n - 2]; // ease in from a standstill so the film starts gently
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]);
  return m;
})();
const timeToP = (s) => {
  s = clamp(s, 0, TL_END);
  for (let i = 1; i < TL.length; i++) if (s <= TL[i][0]) {
    const [t0, p0] = TL[i - 1], [t1, p1] = TL[i], h = t1 - t0, u = (s - t0) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * TLm[i - 1] + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * TLm[i];
  }
  return 1;
};
const pToTime = (p) => { let lo = 0, hi = TL_END; for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (timeToP(mid) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; };

/* ------------------------------------------------------------------ boot */
const $ = (s) => document.querySelector(s);
const html = document.documentElement;
const canvas = $('#gl');
const mobile = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const QS = new URLSearchParams(location.search);
const STILL = QS.has('still');
const DPR_CAP = 1.5;
let pendingDpr = 0;
let dpr = STILL ? parseFloat(QS.get('still') || '.5') : Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : DPR_CAP);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 required');
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<div class="nogl"><h1>Good Steward Compute</h1><p>Power, placed where it belongs.</p><p><a href="index.html" style="color:#daa520">Explore Gridline →</a></p></div>');
  $('#loader').classList.add('done'); throw e;
}
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const pmrem = new THREE.PMREMGenerator(renderer);
const envFocus = pmrem.fromScene(new RoomEnvironment(), .04).texture;

const labels = new Labels($('#labels'));
const ctx = { renderer, mobile, reduced, labels, envFocus, dpr, still: STILL, pointer: { x: 0, y: 0 } };

// the large-viewport height (browser toolbars collapsed): stable while mobile toolbars come and go, so the canvas
// geometry is identical on both pages whatever state the toolbar is in
const fullHeight = () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none'; document.body.appendChild(d); const h = d.offsetHeight; d.remove(); return Math.max(h || 0, innerHeight); };
let W = innerWidth, H = fullHeight();
const px = innerWidth * innerHeight * dpr * dpr;
const post = new Post(renderer, { samples: mobile ? 0 : (px < 2.6e6 ? 4 : 2) });

/* ------------------------------------------------------------------ scenes */
const scenes = {};
const order = [['source', SourceScene, 'Modelling the watershed'], ['turbine', TurbineScene, 'Spinning up the runner'], ['grid', GridScene, 'Surveying the corridor'], ['sub', SubstationScene, 'Checking thermal headroom'], ['tunnel', TunnelScene, 'Following the current'], ['site', SiteScene, 'Walking the site']];

function setSize() {
  W = innerWidth; H = fullHeight();
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  post.setSize(Math.floor(W * dpr), Math.floor(H * dpr), W / H); ctx.dpr = dpr;
  for (const k in scenes) scenes[k].resize(W, H);
}

/* ------------------------------------------------------------------ scroll + autoplay */
const space = $('#scroll-space');
let pTarget = 0, p = 0;
const maxScroll = () => Math.max(1, space.offsetHeight - innerHeight);
let readScroll = () => { if (!player.playing) pTarget = clamp(scrollY / maxScroll()); };
addEventListener('scroll', () => readScroll(), { passive: true });
function jumpTo(f, instant = false) {
  if (instant) { scrollTo(0, f * maxScroll()); pTarget = p = f; return; }
  scrollTo({ top: f * maxScroll(), behavior: 'smooth' });
}
window.__jump = (f) => jumpTo(f, true);

const player = {
  playing: false, ended: false, t: 0, started: false, rate: 1,
  el: $('#player'), btn: $('#play-btn'), lbl: $('#play-lbl'), bar: $('#play-bar'), hint: $('#play-hint'), cursor: $('#cursor'),
  play() {
    scrollTo({ top: scrollY, behavior: 'instant' });   // stop any momentum from a drag, so it doesn't fight the film
    if (this.ended || pTarget > .995) { jumpTo(0, true); this.t = 0; } else this.t = pToTime(pTarget);
    handoff.cancel(); this.playing = true; this.ended = false; this.started = true; this.sync();
  },
  pause() { if (!this.playing) return; this.playing = false; this.sync(); },
  toggle() { this.playing ? this.pause() : this.play(); this.dismissHint(); },
  dismissHint() { this.hint?.classList.add('gone'); },
  sync() {
    html.classList.toggle('is-playing', this.playing);
    const paused = !this.playing && this.started && !this.ended;
    html.classList.toggle('is-paused', paused);
    amb.hold(paused);                                   // paused film = silent score
    this.playing ? wake.on() : wake.off();              // keep the phone screen awake while it plays
    const label = this.playing ? 'Pause' : (this.ended ? 'Replay' : 'Play');
    this.lbl.textContent = label; this.btn.setAttribute('aria-label', label); if (this.cursor) this.cursor.dataset.label = label;
  },
  step(dt) {
    if (!this.playing) return;
    // reading hold: if a line is about to fade before it has been read, ease the film into a slow drift until it has
    const target = readingHold() ? .12 : 1; this.rate += (target - this.rate) * Math.min(1, dt * (target < this.rate ? 3 : 1.5));
    this.t += dt * this.rate; pTarget = timeToP(this.t);
    const y = pTarget * maxScroll(); if (Math.abs(scrollY - y) > .5) scrollTo(0, y);
    if (this.t >= TL_END) { this.playing = false; this.ended = true; this.sync(); if (!STILL) handoff.arm(); }
  },
};
/* keep the screen from dimming while the film plays (phones dim after ~15-30 s without a touch) */
const wake = {
  lock: null,
  async on() {
    if (this.lock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try { this.lock = await navigator.wakeLock.request('screen'); this.lock.addEventListener('release', () => { this.lock = null; }); } catch {}
  },
  off() { const l = this.lock; this.lock = null; l?.release().catch(() => {}); },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && player.playing) wake.on(); });
/* visit counting (stats.goodstewardcompute.com): how far into the film people get, and how they leave it */
const count = (name, props) => { if (!STILL) try { window.stats?.(name, props); } catch {} };
const CHAPTERS = [[.004, '01 Source'], [.13, '02 Head'], [.24, '03 Generation'], [.40, '04 Transmission'], [.515, '05 Latent capacity'],
  [.66, '06 Substation'], [.815, '07 Site'], [.92, '08 Finale'], [.985, '09 End frame']];
let reachedCh = -1;
function trackJourney(q) {
  while (reachedCh + 1 < CHAPTERS.length && q >= CHAPTERS[reachedCh + 1][0]) { reachedCh++; count('Journey', { reached: CHAPTERS[reachedCh][1] }); }
}
function readingHold() {
  const now = performance.now();
  for (const b of beats) {
    const c = b.cad; if (!c || c.t0 < 0 && !c.done) continue;
    if (pTarget < b.out - .02 || pTarget > b.out - .012) continue;   // only in the stretch just before it starts to fade
    if (!c.done || now - c.doneAt < 400) return true;                // safety net for slow devices: the line must be fully landed
  }
  return false;
}
// user intent to scroll → hand control to the scroll position
const takeOver = () => { handoff.cancel(); if (player.playing) { player.pause(); player.dismissHint(); } };
addEventListener('wheel', takeOver, { passive: true });
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.target.closest('a,button,input,textarea')) { e.preventDefault(); player.toggle(); return; }
  if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) takeOver();
});
let touchY = null;
addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
addEventListener('touchmove', (e) => { if (touchY !== null && Math.abs(e.touches[0].clientY - touchY) > 8) takeOver(); }, { passive: true });
// click / tap anywhere that isn't a control toggles play
const INTERACTIVE = 'a,button,input,textarea,select,label,#nav,#rail,.final-cta,#player';
let down = null;
addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, { passive: true });
addEventListener('pointerup', (e) => {
  if (!down || e.button > 0) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
  if (player.playing && !wake.lock) wake.on();                 // some browsers only grant the wake lock after a touch
  if (moved > 8 || e.target.closest(INTERACTIVE)) return;
  // a mouse click toggles play; a tap on a phone (often just to wake the screen) never pauses: drag to explore instead
  if (e.pointerType === 'mouse') player.toggle(); else nudge();
});
// show how the film is controlled: hint text + a pulse on the play button
let nudgeT = 0;
function nudge() {
  const h = player.hint; if (!h) return;
  html.classList.add('hint-on'); h.classList.remove('gone');
  player.el.classList.remove('nudge'); void player.el.offsetWidth; player.el.classList.add('nudge');
  clearTimeout(nudgeT); nudgeT = setTimeout(() => { h.classList.add('gone'); player.el.classList.remove('nudge'); }, 2800);
}
if (matchMedia('(pointer: coarse)').matches && player.hint) { player.hint.textContent = 'Drag to explore the scene'; html.classList.add('touch'); }
player.btn.addEventListener('click', (e) => { e.stopPropagation(); player.toggle(); });
// hand the scan sweep to the Gridline hero so the last frame of the film and the hero are one continuous image
const storeScan = () => { try { sessionStorage.setItem('gsc-scan', JSON.stringify({ r: scenes.grid?.scan.radius.value || 0, at: Date.now() })); } catch {} };
// clicking through: let the score fade before the page changes (it would otherwise cut off mid-note)
$('#explore-cta')?.addEventListener('click', (e) => {
  count('To Gridline', { how: 'Explore button' });
  storeScan(); const ms = amb.fadeOut(.45); if (!ms) return;
  e.preventDefault(); const href = e.currentTarget.href; setTimeout(() => { location.href = href; }, ms);
});
// when the film finishes on its own: a short hold on the final frame (the ring on "Explore Gridline" fills), then continue
// into the Gridline page, which paints only once its map is drawn, so the browser cross-fades between two matching frames
const handoff = {
  armed: false, timer: 0,
  arm() {
    if (this.armed) return; this.armed = true; html.classList.add('handoff');
    this.fadeT = setTimeout(() => { this.faded = !!amb.fadeOut(1.6); }, 1800);   // the score fades over the last 1.6 s of the countdown
    this.timer = setTimeout(() => this.go(), 3400);
  },
  cancel() {
    if (!this.armed) return; this.armed = false; clearTimeout(this.timer); clearTimeout(this.fadeT); html.classList.remove('handoff');
    if (this.faded) { amb.fadeIn(); this.faded = false; }
  },
  go() { if (!this.armed || p < .98) return this.cancel(); storeScan(); count('To Gridline', { how: 'Automatic' }); location.href = 'index.html'; },
};
$('#replay')?.addEventListener('click', (e) => { e.stopPropagation(); count('Replay'); jumpTo(0, true); player.ended = true; player.play(); });
document.querySelectorAll('[data-jump]').forEach(el => el.addEventListener('click', (e) => { e.preventDefault(); player.pause(); jumpTo(parseFloat(el.dataset.jump), reduced); }));
document.querySelectorAll('#rail li').forEach(li => li.addEventListener('click', () => { player.pause(); jumpTo(parseFloat(li.dataset.p)); }));
document.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', (e) => e.preventDefault()));

addEventListener('pointermove', (e) => {
  ctx.pointer.tx = (e.clientX / innerWidth) * 2 - 1; ctx.pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  ctx.pointer.cx = e.clientX; ctx.pointer.cy = e.clientY; ctx.pointer.over = !e.target.closest(INTERACTIVE);
}, { passive: true });
document.addEventListener('pointerleave', () => { ctx.pointer.over = false; });

/* ------------------------------------------------------------------ UI */
// split headlines into words for staggered reveals (keeps <em> styling)
function splitWords(el) {
  let i = 0;
  const walk = (node) => {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(tok => {
          if (!tok) return; if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span'); w.className = 'w'; const s = document.createElement('span'); s.textContent = tok; s.style.setProperty('--i', i++); w.appendChild(s); frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains('w')) walk(n);
    });
  };
  walk(el);
}
const beats = [...document.querySelectorAll('.beat')].map(el => ({ el, in: parseFloat(el.dataset.in), out: parseFloat(el.dataset.out), op: -1, hero: el.classList.contains('beat-hero'), final: el.classList.contains('beat-final') }));
// story cadence: set-up phrase types, the gold phrase lands (see js/typer.js); sound only when the score is on
for (const b of beats) if (!b.final && !b.hero) b.cad = new Cadence(b.el, { onKey: (k) => amb.key(k), onPunch: (s) => amb.punch(s) });
const railItems = [...document.querySelectorAll('#rail li')];
const railFill = $('#rail-fill');
const hud = { volt: $('#hud-volt'), dist: $('#hud-dist') };
const setText = (el, t) => { if (el && el._t !== t) { el._t = t; el.textContent = t; } };
const mq = matchMedia('(max-width:900px)');
function updateUI(p, mode) {
  if (html.dataset.mode !== mode) html.dataset.mode = mode;
  const stacked = mq.matches;
  const now = performance.now();
  for (const b of beats) {
    const f = .012;
    let op = b.hero ? 1 - smooth(b.out - .02, b.out, p) : smooth(b.in, b.in + f, p) * (1 - smooth(b.out - f, b.out, p));
    op = Math.round(op * 1000) / 1000;
    b.cad?.update(now);
    if (op === b.op) continue;
    const entering = op > b.op; b.op = op;
    b.el.classList.toggle('vis', op > 0);
    if (op > .15 && entering) {
      b.el.classList.add('in');
      // type it out when arriving at its start; arriving mid-beat (scrubbing back, seeking) shows it whole
      if (b.cad && b.cad.t0 < 0 && !b.cad.done) { if (STILL || reduced || p > b.in + .035) b.cad.finish(); else b.cad.start(now); }
    }
    if (op === 0) { b.el.classList.remove('in'); b.cad?.reset(); }
    b.el.style.opacity = Math.min(1, op * 1.4);
    const rise = (1 - op) * 14 * (p < b.in + f ? 1 : -1);
    b.el.style.transform = (b.hero || b.final || stacked) ? `translateY(${rise}px)` : `translateY(calc(-50% + ${rise}px))`;
  }
  html.classList.toggle('at-end', p > .982);
  let cur = 0; railItems.forEach((li, i) => { if (p >= parseFloat(li.dataset.p) - .03) cur = i; });
  railItems.forEach((li, i) => li.classList.toggle('on', i === cur && p > .05));
  railFill.style.transform = `scaleY(${p.toFixed(4)})`;
  player.bar.style.transform = `scaleX(${p.toFixed(4)})`;
  setText(hud.volt, p < .3 ? '—' : p < .385 ? '13.8 kV' : p < .705 ? '345 kV' : '34.5 kV');
  let miles = 0; if (p >= .37) miles = scenes.grid?.miles ?? 0; if (p >= .66) miles = 142; if (p >= .79) miles = 142 + smooth(.79, .95, p) * 2.1;
  setText(hud.dist, `${miles.toFixed(1)} mi`);
}

/* ------------------------------------------------------------------ loop */
let last = performance.now(), time = 0, frames = 0, slowAcc = 0, slowN = 0, lastTr = null, lastP = null;
const active = new Map();
const amb = new Ambient();
const soundBtn = $('#sound');
const setSound = (want) => { if (amb.on !== want) { amb.toggle(); if (amb.on) count('Sound on'); } soundBtn.setAttribute('aria-pressed', amb.on); soundBtn.setAttribute('aria-label', amb.on ? 'Turn sound off' : 'Turn sound on'); soundBtn.classList.add('touched'); html.classList.remove('ask-sound'); };
soundBtn.addEventListener('click', (e) => { e.stopPropagation(); setSound(!amb.on); });
$('#sound-yes')?.addEventListener('click', (e) => { e.stopPropagation(); setSound(true); });
$('#sound-no')?.addEventListener('click', (e) => { e.stopPropagation(); html.classList.remove('ask-sound'); });
const cur = { x: innerWidth / 2, y: innerHeight / 2 };

function sceneT(key, p) { const [a, b] = SPANS[key]; return clamp((p - a) / (b - a)); }

function render(now) {
  requestAnimationFrame(render);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  frame(dt);
}
window.__bench = (f, n = 6) => { pTarget = p = f; frame(1 / 30); const gl = renderer.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now(); for (let i = 0; i < n; i++) { frame(1 / 30); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t0) / n; };
window.__renderAt = (f, steps = 3) => { pTarget = p = f; for (let i = 0; i < steps; i++) frame(1 / 30); readScroll = () => {}; return true; };
function frame(dt) {
  time += dt;
  player.step(dt);
  p = Math.abs(pTarget - p) < 1e-5 ? pTarget : damp(p, pTarget, reduced ? 12 : (player.playing ? 6 : 3.4), dt);
  const P = ctx.pointer; P.x = damp(P.x, reduced ? 0 : (P.tx || 0), 2.5, dt); P.y = damp(P.y, reduced ? 0 : (P.ty || 0), 2.5, dt);

  const tr = TRANS.find(t => p >= t.r[0] && p < t.r[1]);
  let A, B = null, m = 0;
  if (tr) { A = scenes[tr.a]; B = scenes[tr.b]; m = smooth(tr.r[0], tr.r[1], p); }
  else { const key = Object.keys(SPANS).reverse().find(k => p >= SPANS[k][0] && p <= SPANS[k][1]) || 'site'; A = scenes[key]; }

  A._dt = dt; A.update(sceneT(A.key, p), dt, time);
  if (B) { B._dt = dt; B.update(sceneT(B.key, p), dt, time); }
  const bA = A.bloom, bB = B ? B.bloom : bA, gA = A.grade, gB = B ? B.grade : gA;
  const vig = (s) => s.key === 'finale' ? .55 : s.mode === 'wire' ? .5 : s.mode === 'real' ? s.grade.vignette : .14;
  const ca = (s) => s.key === 'finale' ? .0018 : s.mode === 'wire' ? .0022 : 0;
  post.render({
    a: A, b: B, tr, m, time, dt,
    bloom: { strength: lerp(bA.strength, bB.strength, m), radius: lerp(bA.radius, bB.radius, m), threshold: lerp(bA.threshold, bB.threshold, m) },
    vignette: lerp(vig(A), vig(B || A), m), ca: lerp(ca(A), ca(B || A), m), exposure: lerp(gA.exposure, gB.exposure, m),
  });

  active.clear();
  active.set(A.key, { camera: A.camera, t: sceneT(A.key, p), weight: B ? 1 - smooth(0, .35, m) : 1, w: W, h: H });
  if (B) active.set(B.key, { camera: B.camera, t: sceneT(B.key, p), weight: smooth(.65, 1, m), w: W, h: H });
  if (active.has('finale')) { const f = active.get('finale'); active.set('grid', { camera: scenes.grid.camera, t: .76, weight: f.weight * smooth(.86, .99, f.t), w: W, h: H }); }
  labels.update(active);
  updateUI(p, (B && m > .5 ? B : A).mode);
  amb.update(p);
  trackJourney(p);
  // sound cues fire once as each transition begins (forward direction only)
  // (audio cues are driven by p inside the score itself)
  lastTr = tr; lastP = p;

  // cursor hint (desktop): a small ring that says what a click will do
  if (player.cursor && finePointer) {
    cur.x = damp(cur.x, P.cx ?? cur.x, 16, dt); cur.y = damp(cur.y, P.cy ?? cur.y, 16, dt);
    player.cursor.style.transform = `translate3d(${cur.x.toFixed(1)}px,${cur.y.toFixed(1)}px,0)`;
    player.cursor.classList.toggle('show', !!P.over && P.cx !== undefined && p < .92);
  }

  // pre-roll the next scene a beat before each transition so its first real frame is never its first draw
  for (const t2 of TRANS) if (!t2._pre && p > t2.r[0] - .03 && p < t2.r[0]) { const nb = scenes[t2.b]; nb._dt = 0; nb.update(0, 0, time); post.preroll(nb); t2._pre = true; }
  // adaptive resolution: judged only on ordinary frames (never mid-transition, where a reallocation would itself cause a hitch)
  // the decision is made on ordinary frames, but the resize itself waits for the middle of the next transition, where a
  // full-screen burn/flash hides the one-frame reallocation instead of it landing mid-scene
  if (!STILL && !tr && ++frames > 90) { slowAcc += dt; slowN++; if (slowN === 60) { const avg = slowAcc / slowN; slowAcc = 0; slowN = 0; if (avg > 1 / 38 && dpr > .85) pendingDpr = Math.max(.85, dpr - .15); } }
  else if (tr) { slowAcc = 0; slowN = 0; if (pendingDpr && m > .45 && m < .6) { dpr = pendingDpr; pendingDpr = 0; setSize(); } }
}

/* ------------------------------------------------------------------ load */
const num = $('#loader-num'), fill = $('#loader-fill'), status = $('#loader-status');
// two fixed-width digit cells, 00–99; "100" only appears for the finish
const setDigits = (str) => { if (num._s === str) return; num._s = str; num.innerHTML = [...str].map(ch => `<span class="d">${ch}</span>`).join(''); };
const setProgress = (f, msg) => { setDigits(String(Math.min(99, Math.floor(f * 100))).padStart(2, '0')); fill.style.transform = `scaleX(${Math.min(1, f)})`; if (msg) status.textContent = msg; };
const finishLoader = () => {
  const L = $('#loader'); fill.style.transform = 'scaleX(1)';
  setTimeout(() => { setDigits('100'); L.classList.add('complete'); }, 120);                       // bar draws away, 100 glows
  setTimeout(() => { L.classList.add('done'); html.classList.add('intro'); }, 1150);                // 100 dissolves into the film
};

async function boot() {
  setSize();
  for (let i = 0; i < order.length; i++) {
    const [key, Cls, msg] = order[i];
    setProgress(i / order.length * .9 + .02, msg); await nextFrame(); await nextFrame();
    const s = new Cls(ctx); s.build(); s.resize(W, H); scenes[key] = s;
    // warm-up: compile every material, including ones hidden at this moment, then render the scene's entry frame
    s.update(.5, 0, 0); const hidden = []; s.scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    renderer.setRenderTarget(post.rtA); renderer.compile(s.scene, s.camera); renderer.render(s.scene, s.camera); renderer.setRenderTarget(null); hidden.forEach(o => { o.visible = false; });
    s.update(0, 0, 0); s.shadowDirty = 0;
    renderer.setRenderTarget(post.rtA); renderer.render(s.scene, s.camera); renderer.setRenderTarget(null);
  }
  scenes.finale = new FinaleScene(scenes.grid, ctx);
  // compile the post pipeline (single, transition, bloom, grade) before the first visible frame
  post.render({ a: scenes.tunnel, b: scenes.tunnel, tr: TRANS[3], m: .5, time: 0, dt: 0, bloom: { strength: .5, radius: .5, threshold: 1 } });
  post.render({ a: scenes.tunnel, time: 0, dt: 0, bloom: { strength: .5, radius: .5, threshold: 1 } });
  post.render({ a: scenes.site, time: 0, dt: 0, bloom: { strength: .5, radius: .5, threshold: 1 } });
  setProgress(1, 'Ready'); await nextFrame();
  const q = QS.get('p');
  readScroll(); if (q !== null) jumpTo(parseFloat(q), true); p = pTarget;
  player.sync();
  if (!STILL) requestAnimationFrame(render); else { window.__ready = true; window.__scenes = scenes; window.__programs = () => renderer.info.programs.length; window.__renderer = renderer; }
  finishLoader();
  // start the film unless the visitor arrived mid-story or prefers reduced motion
  if (!STILL && !reduced && q === null && scrollY < 10) player.play();
  if (!STILL) { setTimeout(() => html.classList.add('hint-on'), 2600); setTimeout(() => player.dismissHint(), 8500); }
}
let rsT = 0;
addEventListener('resize', () => {
  clearTimeout(rsT); rsT = setTimeout(() => {
    if (innerWidth === W && Math.abs(fullHeight() - H) < 140) { readScroll(); return; }
    const nd = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : DPR_CAP); if (nd < dpr) dpr = nd; setSize(); readScroll();
  }, 120);
});
boot().catch(err => { console.error(err); status.textContent = 'Something went wrong — ' + err.message; });
