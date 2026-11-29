import * as THREE from 'three';
import { damp, smooth, monotone } from './util.js';
import { Post } from './post.js';
import { Labels } from './labels.js';
import { GridScene } from './scenes/grid.js';
import { SCAN_SPEED, SCAN_WRAP } from './scenes/finale.js';

const $ = (s) => document.querySelector(s);
const QS = new URLSearchParams(location.search);
const STILL = QS.has('still');
const mobile = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// arriving from the film's final frame: show the hero instantly (no fade-ins) so it reads as the same image
const FROM_JOURNEY = (() => { try { return !!sessionStorage.getItem('gsc-scan'); } catch { return false; } })();
if (FROM_JOURNEY) document.documentElement.classList.add('from-journey');

/* ---------------- reveal-on-scroll + nav ---------------- */
const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
document.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));
if (STILL) document.querySelectorAll('[data-reveal]').forEach(el => el.classList.add('in'));
const nav = $('#nav');
const hero = $('.gl-hero'), copy = $('.hero-copy');
// hero progress: 0 at the top → 1 once the hero has scrolled fully away (natural scroll, no pinning)
const pinP = () => Math.min(1, Math.max(0, scrollY / Math.max(1, hero.offsetHeight)));
// parallax layers: each moves at its own rate as the hero leaves, so the copy separates in depth over the receding map
const layers = [...document.querySelectorAll('[data-speed]')].map(el => ({ el, v: parseFloat(el.dataset.speed) }));
const canvasEl = $('#map'), heroFade = document.querySelectorAll('.hero-foot,.hero-scroll');
const ringSecs = [...document.querySelectorAll('.gl-sec.rings')];
/* ---------------- progress bar + section index ---------------- */
const bar = $('#gl-progress i'), idx = $('.sec-index');
const secs = [...document.querySelectorAll('main .gl-sec[data-name]')];
const links = secs.map((sec, i) => {
  const a = document.createElement('a'); a.href = '#' + sec.id; a.setAttribute('aria-label', sec.dataset.name);
  a.innerHTML = `<span>${String(i + 1).padStart(2, '0')} · ${sec.dataset.name}</span><i></i>`; idx.appendChild(a); return a;
});
let onSec = -1;
const onScroll = () => {
  const k = pinP(), Hh = hero.offsetHeight; nav.classList.toggle('solid', k > .06);
  if (!reduced) {
    // map recedes at ~0.4× scroll speed (it is "further away" than the page)
    if (canvasEl) canvasEl.style.transform = `translate3d(0,${(-k * Hh * .4).toFixed(1)}px,0)`;
    for (const { el, v } of layers) el.style.translate = `0 ${(-k * Hh * v).toFixed(1)}px`;
    if (copy) copy.style.opacity = (1 - smooth(.25, .85, k)).toFixed(3);
    heroFade.forEach(el => { el.style.opacity = (1 - smooth(0, .25, k)).toFixed(3); });
    for (const sec of ringSecs) { const r = sec.getBoundingClientRect(); if (r.bottom < -200 || r.top > innerHeight + 200) continue; sec.style.setProperty('--py', ((r.top + r.height / 2 - innerHeight / 2) * -.18).toFixed(1) + 'px'); }
  }
  const max = document.documentElement.scrollHeight - innerHeight;
  bar.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollY / Math.max(1, max))).toFixed(4)})`;
  idx.classList.toggle('show', k > .9);
  let cur = -1; const mid = innerHeight * .45;
  secs.forEach((sec, i) => { if (sec.getBoundingClientRect().top < mid) cur = i; });
  if (cur !== onSec) { links.forEach((a, i) => a.classList.toggle('on', i === cur)); onSec = cur; }
};
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();

/* ---------------- the conversation: inline form → contact.goodstewardcompute.com/submit.php ---------------- */
{
  const form = $('#enquiry');
  if (form) {
    const ep = form.dataset.endpoint, alertEl = form.querySelector('.cf-alert'), done = form.parentElement.querySelector('.cf-done');
    const btn = form.querySelector('button[type=submit]'), lbl = btn.querySelector('.btn-txt');
    // a signed timing token (anti-bot), fetched the first time the visitor starts the form
    let tokenAsked = false;
    form.addEventListener('focusin', () => {
      if (tokenAsked) return; tokenAsked = true;
      fetch(ep + '?token=1', { headers: { Accept: 'application/json' } }).then(r => r.json()).then(j => { if (j.token) form.token.value = j.token; }).catch(() => {});
    });
    const wrapOf = (name) => { const el = form.elements[name]; const node = el instanceof RadioNodeList ? el[0] : el; return node?.closest('.f,.group,.check'); };
    const clearErr = (w) => { if (!w) return; w.classList.remove('bad'); w.querySelector('.err')?.remove(); };
    const showErr = (name, msg) => { const w = wrapOf(name); if (!w) return; clearErr(w); w.classList.add('bad'); const e = document.createElement('span'); e.className = 'err'; e.textContent = msg; w.appendChild(e); };
    form.addEventListener('input', (e) => clearErr(e.target.closest('.f,.group,.check')));
    form.addEventListener('change', (e) => clearErr(e.target.closest('.f,.group,.check')));
    const alertMsg = (m) => { alertEl.textContent = m || ''; alertEl.hidden = !m; };
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); alertMsg('');
      const f = form.elements, errs = {};
      if (!f.name.value.trim()) errs.name = 'Please tell us your name.';
      if (!f.company.value.trim()) errs.company = 'Please tell us your organisation.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) errs.email = 'Please enter a valid email address.';
      if (!form.querySelector('[name=who]:checked')) errs.who = 'Please choose the closest fit.';
      if (!f.consent.checked) errs.consent = 'Please confirm we may contact you.';
      if (Object.keys(errs).length) { for (const k in errs) showErr(k, errs[k]); wrapOf(Object.keys(errs)[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      btn.disabled = true; lbl.textContent = 'Sending…';
      try {
        const r = await fetch(ep, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.ok) {
          // count it (the two category choices only; nothing typed in the form is sent)
          const pick = (n) => form.querySelector(`[name=${n}]:checked`)?.closest('label')?.textContent.trim() || 'Not given';
          try { window.stats?.('Enquiry sent', { who: pick('who'), load: pick('load'), timeline: pick('when') }); } catch {}
          done.querySelector('.who').textContent = j.first ? ', ' + j.first : '';
          form.hidden = true; done.hidden = false; done.closest('.contact-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (j.errors) for (const k in j.errors) showErr(k, j.errors[k]);
        alertMsg(j.form || (j.errors ? 'A few details need another look.' : 'We couldn’t send your message just now. Please try again in a few minutes.'));
      } catch { alertMsg('We couldn’t reach our server just now. Please check your connection and try again.'); }
      btn.disabled = false; lbl.textContent = 'Send to our team';
    });
  }
}

/* ---------------- the Standard: what the operator expects ↔ the commitment that answers it ---------------- */
{
  const rows = [...document.querySelectorAll('.expects li')], cards = [...document.querySelectorAll('.eight article')];
  const light = (ids) => { rows.forEach(r => r.classList.toggle('hl', ids && r.dataset.c.split(' ').some(c => ids.includes(c)))); cards.forEach(c => c.classList.toggle('hl', !!ids && ids.includes(c.dataset.c))); };
  rows.forEach(r => { r.addEventListener('pointerenter', () => light(r.dataset.c.split(' '))); r.addEventListener('pointerleave', () => light(null)); });
  cards.forEach(c => { c.addEventListener('pointerenter', () => light([c.dataset.c])); c.addEventListener('pointerleave', () => light(null)); });
}

/* ---------------- load shape: a PJM summer peak day ----------------
   System: mean hourly shape of the 20 highest summer-weekday peaks, PJM East 2012–2018, each day normalised to its own peak.
   Flexible load: modelled — 95% baseline, curtailed to 10% while system load is within 2% of its daily peak (2–6 pm),
   15 min ramp down, 30 min ramp back. */
if ($('#shape')) {
  const host = $('#shape');
  const SYSH = [66.5, 62.4, 59.6, 57.9, 57.8, 59.7, 63.5, 69.3, 75.0, 80.8, 86.3, 91.1, 94.7, 97.5, 99.0, 99.7, 100.0, 99.3, 97.1, 93.8, 91.1, 87.9, 81.0, 74.0];
  const wrap = (SYSH[23] + SYSH[0]) / 2;
  const fs = monotone([0, ...SYSH.map((_, h) => h + .5), 24], [wrap, ...SYSH, wrap]);
  const BASE = 95, LOW = 10, C0 = 14, C1 = 18;
  const LK = [[0, BASE], [C0 - .25, BASE], [C0, LOW], [C1, LOW], [C1 + .5, BASE], [24, BASE]];
  const fl = (x) => { for (let i = 1; i < LK.length; i++) if (x <= LK[i][0]) { const [x0, y0] = LK[i - 1], [x1, y1] = LK[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return BASE; };
  // derived figures (computed, not typed in)
  let e = 0; for (let i = 0; i < 2400; i++) e += fl((i + .5) / 100) / 100;
  const util = e / 24, kept = util / BASE;
  const sv = (k, v) => { const el = document.querySelector(`[data-stat="${k}"]`); if (el) el.textContent = v; };
  sv('hours', `${C1 - C0} h`); sv('atpeak', `${LOW}%`); sv('kept', `${Math.round(kept * 100)}%`);
  const hr = (h) => { h = ((h % 24) + 24) % 24; const a = h < 12 ? 'am' : 'pm'; const k = h % 12 === 0 ? 12 : h % 12; return k + ' ' + a; };
  let drawn = false;
  const render = () => {
    const W = host.clientWidth, H = host.clientHeight; if (!W) return;
    const small = W < 560, padL = small ? 40 : 44, padR = small ? 12 : 128, padT = 22, padB = 30;
    const X = (h) => padL + (h / 24) * (W - padL - padR), Y = (v) => padT + (1 - v / 100) * (H - padT - padB);
    const line = (f) => { let d = ''; for (let i = 0; i <= 480; i++) { const h = i / 20; d += (i ? 'L' : 'M') + X(h).toFixed(1) + ',' + Y(f(h)).toFixed(1); } return d; };
    const dl = line(fl);
    const yT = [0, 50, 100].map(v => `<line x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(245,240,232,${v ? .08 : .2})"/><text x="${padL - 8}" y="${Y(v) + 3}" text-anchor="end">${v}%</text>`).join('');
    const xT = [0, 6, 12, 18, 24].map(h => `<text x="${X(h)}" y="${H - 8}" text-anchor="${h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}">${h === 12 ? 'Noon' : hr(h)}</text>`).join('');
    const lx = W - padR + 12;
    host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <defs><linearGradient id="lf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b88716" stop-opacity=".2"/><stop offset="1" stop-color="#b88716" stop-opacity="0"/></linearGradient></defs>
      <rect x="${X(C0)}" y="${padT - 10}" width="${X(C1) - X(C0)}" height="${H - padT - padB + 10}" fill="rgba(106,138,208,.08)"/>
      <text x="${(X(C0) + X(C1)) / 2}" y="${padT - 14}" text-anchor="middle">${small ? 'Peak' : 'System within 2% of peak'}</text>
      ${yT}${xT}
      <path d="${dl}L${X(24)},${Y(0)}L${X(0)},${Y(0)}Z" fill="url(#lf)" class="area" opacity="0" style="transition:opacity 1.6s 1.4s"/>
      <line x1="${X(0)}" x2="${X(24)}" y1="${Y(BASE)}" y2="${Y(BASE)}" stroke="rgba(245,240,232,.45)" stroke-width="1.25" stroke-dasharray="3 5"/>
      ${small ? '' : `<text class="cl sub" x="${X(.4)}" y="${Y(BASE) - 9}">Same load, inflexible</text>`}
      <path d="${line(fs)}" fill="none" stroke="#6a8ad0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="draw"/>
      <path d="${dl}" fill="none" stroke="#b88716" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="draw"/>
      ${small ? '' : `<text class="cl" x="${lx}" y="${Y(BASE) + 4}">Flexible load</text><text class="cl sub" x="${lx}" y="${Y(BASE) + 20}">${BASE}% of capacity</text>
      <text class="cl" x="${lx}" y="${Y(fs(24)) + 10}">System demand</text><text class="cl sub" x="${lx}" y="${Y(fs(24)) + 26}">% of daily peak</text>`}
      ${small ? '' : `<g class="ann"><line x1="${X(16)}" x2="${X(16)}" y1="${Y(LOW) - 8}" y2="${Y(LOW) - 30}" stroke="rgba(245,240,232,.4)"/>
      <text class="cl sub" x="${X(16)}" y="${Y(LOW) - 38}" text-anchor="middle">Steps aside at the peak</text></g>`}
      <g class="xh" opacity="0"><line y1="${padT}" y2="${H - padB}" stroke="rgba(245,240,232,.35)"/>
        <circle r="4.5" fill="#6a8ad0" stroke="#080f24" stroke-width="2" class="ds"/><circle r="4.5" fill="#b88716" stroke="#080f24" stroke-width="2" class="dl"/></g>
    </svg><div class="tip"></div>`;
    const svg = host.querySelector('svg');
    svg.querySelectorAll('.draw').forEach(p => { const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = drawn || STILL ? 0 : L; });
    if (drawn || STILL) svg.querySelector('.area').setAttribute('opacity', 1);
    const xh = svg.querySelector('.xh'), tip = host.querySelector('.tip');
    const move = (ev) => {
      const r = host.getBoundingClientRect(); const x = ev.clientX - r.left;
      const h = Math.max(0, Math.min(23, Math.floor((x - padL) / (W - padL - padR) * 24)));
      const c = h + .5, vs = SYSH[h], vl = Math.round(fl(c)), px = X(c);
      xh.setAttribute('opacity', 1); xh.querySelector('line').setAttribute('x1', px); xh.querySelector('line').setAttribute('x2', px);
      const ds = xh.querySelector('.ds'), dlc = xh.querySelector('.dl'); ds.setAttribute('cx', px); ds.setAttribute('cy', Y(fs(c))); dlc.setAttribute('cx', px); dlc.setAttribute('cy', Y(fl(c)));
      tip.innerHTML = `<b>${hr(h)} – ${hr(h + 1)}${h >= C0 && h < C1 ? ' · curtailed' : ''}</b><div><span><i style="background:#b88716"></i>Flexible load</span><em>${vl}%</em></div><div><span><i style="background:#6a8ad0"></i>System demand</span><em>${vs.toFixed(0)}%</em></div><div><span><i style="background:rgba(245,240,232,.45)"></i>Inflexible</span><em>${BASE}%</em></div>`;
      const tw = tip.offsetWidth; tip.style.left = Math.min(W - tw, Math.max(0, px + (px > W * .6 ? -tw - 16 : 16))) + 'px'; tip.style.top = (padT + 6) + 'px';
      host.classList.add('hover');
    };
    host.onpointermove = move; host.onpointerdown = move;
    host.onpointerleave = () => { xh.setAttribute('opacity', 0); host.classList.remove('hover'); };
  };
  render();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 120); });
  new IntersectionObserver(([en], ob) => {
    if (!en.isIntersecting) return; ob.disconnect(); drawn = true;
    host.querySelectorAll('.draw').forEach(p => { p.style.strokeDashoffset = 0; }); host.querySelector('.area')?.setAttribute('opacity', 1);
  }, { threshold: .35 }).observe(host);
}

/* ---------------- live latent-capacity map behind the hero ---------------- */
const canvas = $('#map');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); if (!renderer.capabilities.isWebGL2) throw 0; }
catch { canvas.remove(); renderer = null; }

if (renderer) {
  let dpr = STILL ? parseFloat(QS.get('still') || '.6') : Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5);
  renderer.setPixelRatio(dpr); renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const labels = new Labels($('#labels'));
  const ctx = { renderer, mobile, reduced, labels, dpr, pointer: { x: 0, y: 0 } };
  const post = new Post(renderer, { samples: mobile ? 0 : 4 });
  const scene = new GridScene(ctx); scene.build();
  let W = 0, H = 0;
// the large-viewport height (browser toolbars collapsed): stable while mobile toolbars come and go, so the canvas
  // geometry is identical on both pages whatever state the toolbar is in
  const fullHeight = () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none'; document.body.appendChild(d); const h = d.offsetHeight; d.remove(); return Math.max(h || 0, innerHeight); };
  const size = () => { const w = innerWidth, h = fullHeight(); if (w === W && h === H) return; W = w; H = h; renderer.setSize(W, H, false); post.setSize(Math.floor(W * dpr), Math.floor(H * dpr), W / H); scene.resize(W, H); };
  size(); addEventListener('resize', size);
  addEventListener('pointermove', (e) => { ctx.pointer.tx = (e.clientX / innerWidth) * 2 - 1; ctx.pointer.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

  const T = scene.targetNode; const cam = scene.camera; const look = new THREE.Vector3();
  // arriving from the film's last frame: continue its scan sweep so the hand-off is the same image
  let scanOff = 0;
  try { const j = JSON.parse(sessionStorage.getItem('gsc-scan') || 'null'); sessionStorage.removeItem('gsc-scan'); if (j && Date.now() - j.at < 20000) scanOff = j.r + (Date.now() - j.at) / 1000 * SCAN_SPEED; } catch {}
  let time = 0, last = performance.now(), visible = true, pin = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe($('.gl-hero'));
  const active = new Map();
  const frame = (dt) => {
    time += dt;
    const P = ctx.pointer; P.x = damp(P.x, reduced ? 0 : (P.tx || 0), 2, dt); P.y = damp(P.y, reduced ? 0 : (P.ty || 0), 2, dt);
    scene.update(.76, dt, time);
    // slow orbit around the node with headroom; the scan keeps sweeping outward
    // while the hero is pinned, scrolling dollies in toward the node with headroom
    pin = damp(pin, pinP(), 5, dt); const e = pin * pin * (3 - 2 * pin);
    const a = -.75 + time * (reduced ? 0 : .018) + P.x * .08 + e * .35, R = (mobile ? 3600 : 3000) * (1 - e * .42), h = (mobile ? 2700 : 2100) * (1 - e * .45);
    cam.position.set(T.x - 300 * (1 - e) + Math.cos(a) * R, T.y + h - P.y * 200, T.z + 400 * (1 - e) + Math.sin(a) * R);
    look.set(T.x - 150 * (1 - e), T.y, T.z + 300 * (1 - e)); cam.lookAt(look); scene.setFov(36);
    scene.setFrame(.2 * (1 - e * .7), -.08);
    scene.scan.radius.value = (time * SCAN_SPEED + scanOff) % SCAN_WRAP; scene.scan.amt.value = .3;
    scene.fogU.value = .00014; scene.scene.fog.density = .00014; scene.sky.position.copy(cam.position);
    post.render({ a: scene, time, dt, bloom: scene.bloom, vignette: .55, ca: .0018, exposure: 1 });
    active.set('grid', { camera: cam, t: .76, weight: 1 - smooth(.8, 1.05, pin), w: W, h: H });
    labels.update(active);
  };
  const loop = (now) => { requestAnimationFrame(loop); const dt = Math.min(.05, (now - last) / 1000); last = now; if (visible || time < .5) frame(dt); };
  if (STILL) { for (let i = 0; i < 4; i++) frame(1 / 30); window.__glFrame = (n = 30) => { for (let i = 0; i < n; i++) frame(1 / 30); return true; }; window.__ready = true; }
  else requestAnimationFrame(loop);
  requestAnimationFrame(() => canvas.classList.add('ready'));
}
if (!renderer && STILL) window.__ready = true;

/* ---------------- leaving for the journey ----------------
   fade the page out first, then go; the browser's own cross-fade is only wanted the other way (journey → Gridline).
   On phones its snapshot can jump while the toolbar resizes, which nudged the hero buttons as the page left. */
addEventListener('pageswap', (e) => { e.viewTransition?.skipTransition(); });
document.querySelectorAll('a[href^="journey.html"]').forEach(a => a.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
  e.preventDefault(); document.documentElement.classList.add('leaving');
  setTimeout(() => { location.href = a.href; }, reduced ? 0 : 320);
}));
addEventListener('pageshow', (e) => { if (e.persisted) document.documentElement.classList.remove('leaving'); });
