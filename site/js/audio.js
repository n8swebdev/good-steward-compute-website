// Generative score for the journey. No audio files: everything is synthesised with WebAudio.
// Structure follows the film's progress p (0..1), so scrubbing stays in sync:
//   a voice-led string pad in D moving chord to chord by chapter, a sub bass, a tempo-locked arpeggio that
//   becomes the "current" over the transmission lines, glassy droplets at the water, turbine rumble, wind,
//   substation crackle, a riser through the energy tunnel, and cinematic hits on every major transition.
// Every scheduling call takes an explicit audio time, so the same engine renders offline (see dev/sound.html).
import { smooth } from './util.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const band = (p, a, b, fi = .02, fo = .02) => smooth(a - fi, a, p) * (1 - smooth(b, b + fo, p));

// chords: six pad voices (voice-led, D3–E5) + a bass root
const CH = {
  D:   { v: [57, 62, 64, 66, 69, 74], r: 38 },   // Dadd9
  G:   { v: [55, 59, 62, 66, 69, 71], r: 43 },   // Gmaj7(add9)
  Bm:  { v: [54, 59, 61, 62, 66, 73], r: 35 },   // Bm(add9)
  A:   { v: [57, 62, 64, 69, 71, 76], r: 33 },   // Asus
  Em:  { v: [55, 59, 62, 64, 66, 71], r: 40 },   // Em9
  Fsm: { v: [54, 57, 61, 64, 66, 69], r: 42 },   // F#m7
};
// chord by chapter (p where it begins)
const PROG = [[0, 'D'], [.09, 'G'], [.14, 'Bm'], [.205, 'A'], [.24, 'D'], [.31, 'G'], [.37, 'Em'], [.40, 'D'], [.46, 'A'],
  [.515, 'Bm'], [.56, 'G'], [.60, 'D'], [.63, 'Em'], [.70, 'Fsm'], [.75, 'A'], [.80, 'D'], [.87, 'G'], [.92, 'A'], [.985, 'D']];
// one-shots, fired when playback crosses p going forward (risers start ~1.6 s ahead of their hit in autoplay)
const CUES = [[.192, 'riser'], [.21, 'dive'], [.347, 'riser'], [.37, 'burn'], [.515, 'reveal'], [.6116, 'riser'], [.63, 'burn'],
  [.77, 'zap'], [.80, 'bloom'], [.9013, 'riser'], [.92, 'burn'], [.985, 'resolve']];
const PENTA = [62, 64, 66, 69, 71];             // D major pentatonic for droplets / bells
const BPM = 84, S16 = 60 / BPM / 4;

export class Ambient {
  constructor() { this.on = false; this.ctx = null; this.held = false; }

  init(C) {
    C = this.ctx = C || new (window.AudioContext || window.webkitAudioContext)();
    const g = (v = 0, to) => { const n = C.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const filt = (type, f, q = .7, to) => { const n = C.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };
    this.g = g; this.filt = filt;

    // ---- master chain: high-pass → glue compressor → limiter
    const master = this.master = g(0, C.destination);
    const lim = C.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12; lim.connect(master);
    const glue = C.createDynamicsCompressor(); glue.threshold.value = -16; glue.knee.value = 8; glue.ratio.value = 2.5; glue.attack.value = .02; glue.release.value = .3; glue.connect(lim);
    const pre = this.pre = filt('highpass', 26, .7, glue);

    // ---- reverb (generated stereo impulse: 3.6 s, darkening tail)
    const rev = C.createConvolver(); rev.normalize = true; rev.buffer = this.impulse(3.6); this.revIn = g(1); this.revIn.connect(rev); rev.connect(g(.42, pre));
    const send = (node, amt) => { node.connect(g(amt, this.revIn)); };

    // ---- noise sources
    const noiseBuf = (type) => {
      const len = C.sampleRate * 6, b = C.createBuffer(2, len, C.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (type === 'brown') { last = (last + .02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
      return b;
    };
    this.white = noiseBuf('white'); this.brown = noiseBuf('brown');
    const loop = (buf) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0); return s; };

    // ---- pad: 6 voices × 2 detuned saws, panned across the field, one shared low-pass that opens with intensity
    this.padOut = g(0, pre); send(this.padOut, .55);
    this.padLP = filt('lowpass', 700, .5, this.padOut);
    this.voices = CH.D.v.map((m, i) => {
      const vg = g(.05); const pan = C.createStereoPanner(); pan.pan.value = (i / 5 - .5) * 1.2; vg.connect(pan); pan.connect(this.padLP);
      const oscs = [-7, 7].map(dt => { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = dt; o.connect(vg); o.start(0); return o; });
      const lfo = C.createOscillator(); lfo.frequency.value = .06 + i * .023; const lg = g(.018); lfo.connect(lg); lg.connect(vg.gain); lfo.start(0);
      return { oscs, vg };
    });
    // a soft sine choir an octave up, for air on the big chords
    this.airOut = g(0, pre); send(this.airOut, .8);
    this.air = [0, 2, 4].map(i => { const o = C.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(CH.D.v[i] + 12); const vg = g(.08, this.airOut); o.connect(vg); o.start(0); return o; });
    // sub bass
    this.subOut = g(0, pre);
    this.sub = C.createOscillator(); this.sub.type = 'sine'; this.sub.frequency.value = mtof(CH.D.r); this.sub.connect(this.subOut); this.sub.start(0);
    this.sub2 = C.createOscillator(); this.sub2.type = 'triangle'; this.sub2.frequency.value = mtof(CH.D.r + 12); this.sub2.connect(g(.18, this.subOut)); this.sub2.start(0);

    // ---- arpeggio bus: dry + dotted-eighth echo + reverb
    this.arpBus = g(1, pre); send(this.arpBus, .35);
    const dly = C.createDelay(2); dly.delayTime.value = S16 * 3; const fb = g(.34); const dlp = filt('lowpass', 2400, .5);
    this.arpBus.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); const dpan = C.createStereoPanner(); dpan.pan.value = .45; dlp.connect(dpan); dpan.connect(g(.5, pre)); send(dlp, .3);
    // ---- bells / droplets: mostly reverb
    this.bellBus = g(.5, pre); send(this.bellBus, 1);
    // ---- typing / landing bus (story cadence): close, dry-ish, a touch of room
    this.uiBus = g(.8, pre); send(this.uiBus, .12);
    // ---- fx bus for hits
    this.fxBus = g(.9, pre); send(this.fxBus, .45);

    // ---- textures
    this.waterG = g(0, pre); send(this.waterG, .25);
    { const wl = filt('lowpass', 900, .6, this.waterG); const wh = filt('highpass', 170, .6, wl); loop(this.brown).connect(wh); }
    const hiss = filt('bandpass', 2600, .7); loop(this.white).connect(hiss); hiss.connect(g(.035, this.waterG));
    this.rumbleG = g(0, pre);
    const rum = filt('lowpass', 160, .9, this.rumbleG); const rumHP = filt('highpass', 38, .7, rum); loop(this.brown).connect(rumHP);
    const rot = filt('bandpass', 380, 2.5); loop(this.white).connect(rot); const rotG = g(.0); rot.connect(rotG); rotG.connect(this.rumbleG);
    const rotL = C.createOscillator(); rotL.frequency.value = 5.6; const rotD = g(.025); rotL.connect(rotD); rotD.connect(rotG.gain); rotL.start(0);
    this.windG = g(0, pre); send(this.windG, .3);
    const wbp = filt('bandpass', 700, .45, this.windG); loop(this.white).connect(wbp);
    const wl = C.createOscillator(); wl.frequency.value = .07; const wlg = g(380); wl.connect(wlg); wlg.connect(wbp.frequency); wl.start(0);
    // tunnel riser (continuous, follows p so scrubbing works)
    this.tunG = g(0, pre); send(this.tunG, .5);
    this.tunBP = filt('bandpass', 300, 1.4, this.tunG); loop(this.white).connect(this.tunBP);
    this.tunTone = C.createOscillator(); this.tunTone.type = 'sawtooth'; this.tunTone.frequency.value = mtof(50); const tlp = filt('lowpass', 1800, .5); this.tunTone.connect(tlp); tlp.connect(g(.05, this.tunG)); this.tunTone.start(0);

    this.state = { chord: -1, lastP: null, lastParam: -1, nextStep: 0, step: 0, nextBell: 0, nextCrack: 0 };
  }

  impulse(sec) {
    const C = this.ctx, sr = C.sampleRate, len = Math.floor(sr * sec), b = C.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len, k = .5 - .42 * t;          // one-pole low-pass that darkens over the tail
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - t, 2.4) * (i < sr * .012 ? i / (sr * .012) : 1);
      }
    }
    return b;
  }

  toggle() {
    if (!this.ctx) this.init();
    this.on = !this.on; const now = this.ctx.currentTime;
    if (this.on) this.ctx.resume();
    this.master.gain.cancelScheduledValues(now); this.master.gain.setTargetAtTime(this.on && !this.held ? .72 : 0, now, this.on ? .8 : .25);
    if (this.on && this.state) this.state.lastP = null;   // don't fire cues for everything skipped while muted
    return this.on;
  }
  cue() {}   // kept for compatibility: cues are now driven by p inside tick()
  /** Fade the whole score out (e.g. before leaving for the Gridline page). Returns ms until silent. */
  fadeOut(sec = 1) {
    if (!this.ctx || !this.on) return 0; const now = this.ctx.currentTime, g = this.master.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + sec);
    return sec * 1000;
  }
  /** Undo a fade (the visitor cancelled the hand-off). */
  fadeIn(sec = .6) { if (!this.ctx || !this.on) return; const now = this.ctx.currentTime, g = this.master.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(.72, now + sec); }

  /** Silence the score while the film is paused, and bring it back when it plays (keeps the sound setting as is). */
  hold(on) {
    if (this.held === on) return; this.held = on;
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime, g = this.master.gain;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
    if (on) g.linearRampToValueAtTime(0, now + .45);
    else { if (this.ctx.state !== 'running') this.ctx.resume(); g.linearRampToValueAtTime(.72, now + .8); if (this.state) this.state.lastP = null; }
  }
  update(p) { if (this.ctx && this.on && !this.held) this.tick(this.ctx.currentTime, p); }

  /** Advance the score to audio time t at film progress p. Safe to call every frame. */
  tick(t, p) {
    const B = (a, b, fi, fo) => band(p, a, b, fi, fo);
    const S = this.state;
    // ---- one-shots on forward crossings (ignore jumps, e.g. seeking)
    if (S.lastP !== null && p > S.lastP && p - S.lastP < .03) for (const [cp, k] of CUES) if (S.lastP < cp && p >= cp) this.hit(k, t + .02);
    S.lastP = p;

    // ---- chord changes glide every voice to its new note
    let ci = 0; for (let i = 0; i < PROG.length; i++) if (p >= PROG[i][0]) ci = i;
    if (ci !== S.chord) {
      const c = CH[PROG[ci][1]], tau = S.chord < 0 ? .01 : .28; S.chord = ci; this.chordNow = c;
      this.voices.forEach((v, i) => v.oscs.forEach(o => o.frequency.setTargetAtTime(mtof(c.v[i]), t, tau)));
      this.air.forEach((o, j) => o.frequency.setTargetAtTime(mtof(c.v[j * 2] + 12), t, tau));
      this.sub.frequency.setTargetAtTime(mtof(c.r), t, tau * .6); this.sub2.frequency.setTargetAtTime(mtof(c.r + 12), t, tau * .6);
    }

    // ---- continuous levels (throttled)
    if (t - S.lastParam > .045) {
      S.lastParam = t; const set = (prm, v, tau = .35) => prm.setTargetAtTime(v, t, tau);
      const tun = smooth(.77, .80, p) * (1 - smooth(.802, .812, p));
      set(this.padOut.gain, .55 * (.16 + .1 * smooth(.08, .16, p) + .08 * B(.40, .63) + .12 * B(.515, .63) - .06 * B(.66, .77) + .16 * B(.80, .92, .01) + .06 * smooth(.92, .97, p)) * (1 - .6 * tun), .6);
      set(this.padLP.frequency, 520 + 420 * smooth(.2, .3, p) + 900 * B(.40, .63) + 900 * B(.515, .63) - 300 * B(.66, .77) + 1300 * B(.80, .92, .01) + 300 * smooth(.92, 1, p), .8);
      set(this.airOut.gain, .05 * B(.0, .12) + .08 * B(.515, .63) + .1 * B(.80, .95, .01) + .06 * smooth(.95, 1, p), 1.2);
      set(this.subOut.gain, .45 * (.1 * B(.13, .24) + .2 * B(.24, .40) + .28 * B(.40, .63) + .16 * B(.63, .77) + .24 * B(.80, .95, .01) + .14 * smooth(.95, 1, p)), .5);
      set(this.waterG.gain, .3 * B(0, .26, .01, .04) * (.6 + .4 * B(.09, .2)), .5);
      set(this.rumbleG.gain, .14 * B(.245, .385, .02, .02), .5);
      set(this.windG.gain, .07 * B(.40, .515) + .1 * B(.815, .95, .02, .03), .8);
      set(this.tunG.gain, .22 * tun, .12);
      set(this.tunBP.frequency, 300 * Math.pow(22, smooth(.77, .80, p)), .1);
      set(this.tunTone.frequency, mtof(45 + 24 * smooth(.77, .80, p)), .1);
    }

    // ---- tempo-locked arpeggio (density + register by chapter)
    const dens = p < .26 ? 0 : p < .37 ? 2 : p < .40 ? 0 : p < .515 ? 4 : p < .62 ? 2 : p < .67 ? 0 : p < .76 ? 1 : 0;
    const arpG = .55 * (.2 * B(.26, .37) + .28 * B(.40, .515, .01) + .17 * B(.515, .62) + .18 * B(.67, .76));
    const oct = p < .40 ? -12 : p < .515 ? 0 : p < .62 ? 12 : -12;
    const cut = p < .40 ? 900 : p < .515 ? 2600 : p < .62 ? 3400 : 700;
    if (S.nextStep < t) S.nextStep = t + .02;
    while (S.nextStep < t + .15) {
      const st = S.step++, stride = dens ? 4 / dens : 0;
      if (dens && arpG > .01 && st % stride === 0 && this.chordNow) {
        const tones = [...this.chordNow.v].sort((a, b) => a - b), pat = [0, 2, 4, 5, 3, 1, 4, 2];
        const m = tones[pat[(st / stride) % pat.length]] + oct;
        this.pluck(mtof(m), S.nextStep, arpG * (st % 16 === 0 ? 1.25 : 1), cut, dens === 1 ? .5 : .22);
      }
      S.nextStep += S16;
    }

    // ---- droplets / bells (Poisson)
    const bellRate = 1.3 * B(0, .12, .01) + .45 * B(.12, .22) + .5 * B(.52, .62) + .28 * B(.82, .95) + .22 * smooth(.95, 1, p);
    if (S.nextBell < t) S.nextBell = t + .05;
    while (S.nextBell < t + .15) {
      if (bellRate > .02 && Math.random() < Math.min(1, bellRate * .25)) {
        const hi = p < .22 ? 12 + (Math.random() < .4 ? 12 : 0) : p < .7 ? 24 : 12;
        this.bell(mtof(PENTA[Math.floor(Math.random() * PENTA.length)] + hi), S.nextBell, (p < .22 ? .07 : .055) * (.6 + Math.random() * .5), p < .22 ? 1.4 : 3.2);
      }
      S.nextBell += .25;
    }
    // ---- substation crackle
    const crack = 2.5 * B(.66, .77, .01);
    if (S.nextCrack < t) S.nextCrack = t + .05;
    while (S.nextCrack < t + .15) { if (crack > .05 && Math.random() < crack * .06) this.crackle(S.nextCrack, .05 + Math.random() * .06); S.nextCrack += .06; }
  }

  // ---------------------------------------------------------------- voices
  env(gp, t, a, peak, d, sus = 0) { gp.cancelScheduledValues(t); gp.setValueAtTime(0, t); gp.linearRampToValueAtTime(peak, t + a); gp.setTargetAtTime(sus, t + a, d / 4); }
  pluck(f, t, amp, cut, dec) {
    const C = this.ctx, o1 = C.createOscillator(), o2 = C.createOscillator(); o1.type = 'triangle'; o2.type = 'square';
    o1.frequency.value = f; o2.frequency.value = f; o2.detune.value = 5;
    const lp = this.filt('lowpass', cut, 2); lp.frequency.setValueAtTime(cut * 2.4, t); lp.frequency.setTargetAtTime(cut * .5, t, dec * .5);
    const og2 = this.g(.18); o2.connect(og2); og2.connect(lp); o1.connect(lp);
    const v = this.g(0, this.arpBus); lp.connect(v); this.env(v.gain, t, .004, amp, dec);
    o1.start(t); o2.start(t); o1.stop(t + dec * 3 + .1); o2.stop(t + dec * 3 + .1);
  }
  bell(f, t, amp, dec) {
    const C = this.ctx, v = this.g(0, this.bellBus);
    [[1, 1], [2.76, .25], [5.4, .08]].forEach(([r, a]) => { const o = C.createOscillator(); o.frequency.value = f * r; const og = this.g(a, v); o.connect(og); o.start(t); o.stop(t + dec * 2.5); });
    this.env(v.gain, t, .003, amp, dec);
  }
  noise(t, dur, type, f0, f1, q, amp, attack = .01, to = this.fxBus) {
    const C = this.ctx, s = C.createBufferSource(); s.buffer = this.white; const f = this.filt(type, f0, q); f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const v = this.g(0, to); s.connect(f); f.connect(v); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(amp, t + attack); v.gain.setTargetAtTime(0, t + attack, Math.max(.01, (dur - attack) / 3));
    s.start(t, Math.random() * 3); s.stop(t + dur + .5);
  }
  tone(t, dur, type, f0, f1, amp, attack = .01, glide) {
    const C = this.ctx, o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + (glide ?? dur));
    const v = this.g(0, this.fxBus); o.connect(v); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(amp, t + attack); v.gain.setTargetAtTime(0, t + attack, Math.max(.01, (dur - attack) / 3.5));
    o.start(t); o.stop(t + dur + .6);
  }
  crackle(t, amp) { for (let k = 0; k < 1 + Math.floor(Math.random() * 3); k++) this.noise(t + k * (.012 + Math.random() * .03), .03, 'highpass', 2600 + Math.random() * 3000, 1800, .8, amp, .001); }
  braam(t, notes, amp, dur) {
    const C = this.ctx, lp = this.filt('lowpass', 160, 1.1); lp.frequency.setValueAtTime(160, t); lp.frequency.exponentialRampToValueAtTime(1500, t + .35); lp.frequency.setTargetAtTime(240, t + .4, dur / 4);
    const v = this.g(0, this.fxBus); lp.connect(v); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(amp, t + .05); v.gain.setTargetAtTime(0, t + .3, dur / 3.5);
    notes.forEach(m => [-9, 0, 9].forEach(dt => { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 1); }));
  }

  /** Story cadence: soft mechanical key (kind: 'key' | 'soft' | 'space'). */
  key(kind, at) {
    if (!this.ctx || !this.on || this.held) return; const C = this.ctx, t = (at ?? C.currentTime) + .005;
    if (t - (this._lastKey || 0) < .028) return; this._lastKey = t;
    const soft = kind === 'soft' ? .6 : 1, sp = kind === 'space', r = Math.random();
    const pan = C.createStereoPanner(); pan.pan.value = (Math.random() - .5) * .35; pan.connect(this.uiBus);
    // switch click: a very short band of noise
    const s = C.createBufferSource(); s.buffer = this.white; const bp = this.filt('bandpass', sp ? 1900 : 3200 + r * 2200, 1.3); const v = this.g(0, pan);
    s.connect(bp); bp.connect(v); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime((sp ? .05 : .075) * soft, t + .0015); v.gain.setTargetAtTime(0, t + .0015, sp ? .012 : .006);
    s.start(t, Math.random() * 4); s.stop(t + .08);
    // key-bottoming "thock": a small damped body
    const o = C.createOscillator(); o.type = 'triangle'; const f = sp ? 120 : 170 + r * 70; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + .04);
    const ov = this.g(0, pan); o.connect(ov); ov.gain.setValueAtTime(0, t); ov.gain.linearRampToValueAtTime((sp ? .11 : .07) * soft, t + .002); ov.gain.setTargetAtTime(0, t + .002, sp ? .022 : .012);
    o.start(t); o.stop(t + .12);
  }
  /** Story cadence: the gold phrase lands. strength 1 = normal, 1.5 = the payoff line. */
  punch(strength = 1, at) {
    if (!this.ctx || !this.on || this.held) return; const C = this.ctx, t = (at ?? C.currentTime) + .01, k = strength;
    this.tone(t, .55, 'sine', 96, 40, .42 * k, .004, .26);                             // weight
    this.noise(t, .5, 'lowpass', 1100, 140, .7, .1 * k, .004);                          // body
    this.noise(t, .05, 'highpass', 3000, 2400, .7, .07 * k, .001);                       // transient
    const root = this.chordNow ? this.chordNow.r : 38;                                   // a low tone in the current key
    this.tone(t, 2.6, 'sine', mtof(root + 12), mtof(root + 12), .1 * k, .01);
    this.tone(t, 2.6, 'triangle', mtof(root + 19), mtof(root + 19), .025 * k, .02);
    if (k > 1.2) { this.bell(mtof(root + 36), t + .06, .05, 3.5); this.bell(mtof(root + 43), t + .14, .035, 3.5); this.noise(t, 2.5, 'highpass', 7000, 4500, .5, .04, .02); }
  }

  /** Cinematic one-shots. */
  hit(kind, t) {
    if (kind === 'riser') { this.noise(t, 1.6, 'bandpass', 500, 7000, 1.6, .16, 1.55); this.tone(t, 1.6, 'sine', mtof(57), mtof(69), .05, 1.5); }
    if (kind === 'dive') { this.noise(t, 1.6, 'bandpass', 3200, 260, .9, .22, .04); this.tone(t, .9, 'sine', 90, 38, .55, .005, .5); this.noise(t + .05, 2.5, 'lowpass', 900, 200, .6, .12, .2); }
    if (kind === 'burn') { this.braam(t, [26, 38, 45], .2, 4.2); this.tone(t, 1.8, 'sine', 72, 30, .7, .005, 1.1); this.noise(t, 1.4, 'lowpass', 3000, 300, .5, .16, .005); this.noise(t + .1, 4, 'highpass', 5000, 3000, .5, .035, .3); }
    if (kind === 'reveal') {
      [[38, .32], [50, .12], [57, .06]].forEach(([m, a]) => [[1, 1], [2.0, .3], [2.76, .18], [5.4, .05]].forEach(([r, k]) => this.tone(t, 6.5, 'sine', mtof(m) * r, mtof(m) * r * .995, a * k, .02)));
      this.bell(mtof(81), t + .02, .06, 4); this.bell(mtof(86), t + .35, .04, 4);
    }
    if (kind === 'zap') { this.crackle(t, .3); this.crackle(t + .06, .22); this.tone(t, .6, 'sine', 110, 45, .5, .003, .35); this.noise(t, .5, 'highpass', 6000, 2500, .7, .12, .002); }
    if (kind === 'bloom') {
      this.tone(t, 2.4, 'sine', 70, 36, .6, .01, 1.5);
      [74, 78, 81, 86, 88].forEach((m, i) => this.tone(t + i * .04, 6, 'sine', mtof(m), mtof(m), .045, .08));
      this.noise(t, 4, 'highpass', 7000, 4000, .5, .06, .02); this.noise(t, 2.2, 'lowpass', 1400, 200, .5, .1, .02);
    }
    if (kind === 'resolve') {
      this.tone(t, 2.6, 'sine', 60, 38, .35, .02, 1.6);
      [62, 69, 74, 78, 81].forEach((m, i) => this.bell(mtof(m + 12), t + .12 + i * .09, .05, 5));
    }
  }
}
