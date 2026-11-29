// Story cadence: each headline is a one-two punch, so it is revealed as one.
//   1. the set-up phrase types in at reading pace behind a gold caret (soft key clicks when sound is on)
//   2. a held breath, then the gold phrase lands whole: blur → sharp, with a low impact
//   3. the follow-up line types in, or lands as a second punch when it is the payoff ("We find it.")

const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // deterministic jitter

export class Cadence {
  constructor(beat, { onKey, onPunch } = {}) {
    this.el = beat; this.onKey = onKey || (() => {}); this.onPunch = onPunch || (() => {});
    this.events = []; this.caret = document.createElement('i'); this.caret.className = 'caret'; this.caret.setAttribute('aria-hidden', 'true');
    let t = .3, n = 0;
    const typeNode = (root, rate, soft) => {
      // wrap every character of the text nodes under root (except inside <em>) in spans; spaces stay as text so lines wrap naturally
      const walk = (node) => [...node.childNodes].forEach(c => {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(tok => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); t += .9 / rate; this.events.push({ t, kind: 'space', soft }); return; }
            const w = document.createElement('span'); w.className = 'wd';
            for (const ch of tok) {
              const s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; w.appendChild(s);
              t += (1 / rate) * (.6 + rnd(n++) * .8);
              this.events.push({ t, kind: 'char', el: s, soft });
              if (/[,;]/.test(ch)) t += .16; if (/[.!?…]/.test(ch)) t += .26;
            }
            frag.appendChild(w);
          });
          c.replaceWith(frag);
        } else if (c.nodeType === 1 && c.tagName !== 'EM') walk(c);
      });
      walk(root);
    };
    const punchNode = (el, strength) => {
      const words = []; let k = 0;
      const walk = (node) => [...node.childNodes].forEach(c => {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(tok => { if (!tok) return; if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); return; } const w = document.createElement('span'); w.className = 'pw'; w.style.setProperty('--k', k++); w.textContent = tok; frag.appendChild(w); words.push(w); });
          c.replaceWith(frag);
        } else if (c.nodeType === 1) walk(c);
      });
      walk(el); el.classList.add('punch');
      this.events.push({ t, kind: 'punch', el, strength });
      t += .45 + k * .055;
    };
    const head = beat.querySelector('h2, blockquote'), em = head?.querySelector('em'), say = beat.querySelector('.say');
    const quote = head?.tagName === 'BLOCKQUOTE';
    if (head) {
      typeNode(head, quote ? 30 : 24, false);
      if (em) { t += .55; punchNode(em, 1); }
    }
    if (say) {
      t += .65;
      const short = say.textContent.trim().split(/\s+/).length <= 4;      // a short payoff line lands; a longer one types
      if (short) punchNode(say, 1.5); else typeNode(say, 30, true);
    }
    this.total = t + .2; this.i = 0; this.t0 = -1; this.done = false;
  }
  start(now) { this.reset(); this.t0 = now; }
  finish() { for (const e of this.events) this.apply(e, true); this.i = this.events.length; this.caret.remove(); this.done = true; this.doneAt = performance.now(); this.el.classList.add('typed'); }
  reset() {
    for (const e of this.events) { if (e.kind === 'char') e.el.classList.remove('on'); if (e.kind === 'punch') e.el.classList.remove('punched'); }
    this.i = 0; this.t0 = -1; this.done = false; this.caret.remove(); this.el.classList.remove('typed');
  }
  apply(e, silent) {
    if (e.kind === 'char') { e.el.classList.add('on'); e.el.after(this.caret); if (!silent) this.onKey(e.soft ? 'soft' : 'key'); }
    else if (e.kind === 'space') { if (!silent) this.onKey('space'); }
    else if (e.kind === 'punch') { this.caret.remove(); e.el.classList.add('punched'); if (!silent) this.onPunch(e.strength); }
  }
  update(now) {
    if (this.t0 < 0 || this.done) return;
    const el = (now - this.t0) / 1000;
    let sounded = 0;
    while (this.i < this.events.length && this.events[this.i].t <= el) {
      const e = this.events[this.i++];
      // never machine-gun clicks after a dropped frame: at most two key sounds per frame
      this.apply(e, e.kind !== 'punch' && ++sounded > 2);
    }
    if (this.i >= this.events.length) { this.done = true; this.doneAt = now; this.el.classList.add('typed'); }
  }
}
