// sound.js — Echo interface sounds, made in the browser (Web Audio), no sound files.
// Soft tuned taps rather than bleeps: every sound has a gentle attack, a few partials that die away at their own
// pace (like a small mallet on wood or glass), a low-pass and a touch of room (a generated impulse response), so
// they sit quietly next to the music. Switchable; the choice is remembered.
const KEY = "echo-sound";

export const Sfx = (() => {
  let ctx = null;
  let out = null; // master level
  let dry = null; // → out
  let wet = null; // → room → out
  let noise = null;
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== "off"; } catch (_) { /* storage blocked: default on */ }
  const LEVEL = 0.8;

  /** A small, dark room: decaying stereo noise that gets darker as it decays. */
  function roomImpulse(ac) {
    const len = Math.round(ac.sampleRate * 1.4);
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ac.sampleRate;
        const k = 0.35 + 0.6 * Math.exp(-t * 3); // brighter at first, darker later
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.exp(-t * 4.2) * (t < 0.012 ? t / 0.012 : 1);
      }
    }
    return buf;
  }

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC({ latencyHint: "interactive" }); } catch (_) { ctx = new AC(); }
    out = ctx.createGain();
    out.gain.value = enabled ? LEVEL : 0;
    const tone = ctx.createBiquadFilter(); // takes the edge off everything
    tone.type = "lowpass";
    tone.frequency.value = 7500;
    tone.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor(); // never harsh, never loud
    comp.threshold.value = -20;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    out.connect(tone).connect(comp).connect(ctx.destination);
    dry = ctx.createGain();
    dry.connect(out);
    const room = ctx.createConvolver();
    room.buffer = roomImpulse(ctx);
    wet = ctx.createGain();
    wet.gain.value = 0.22;
    wet.connect(room).connect(out);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } // brown noise
    return ctx;
  }

  const unlock = () => { if (init() && ctx.state === "suspended") ctx.resume(); };
  ["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, unlock, { passive: true, capture: true }));
  document.addEventListener("visibilitychange", () => { if (ctx) (document.hidden ? ctx.suspend() : ctx.resume()); });

  const ready = () => enabled && ctx && ctx.state === "running";
  const r = (a, b) => a + Math.random() * (b - a);

  /** Output for one sound: panned, with its share of room. */
  function voice(pan = 0, room = 1) {
    const g = ctx.createGain();
    let node = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      node = p;
    }
    node.connect(dry);
    if (room > 0) {
      const send = ctx.createGain();
      send.gain.value = room;
      node.connect(send).connect(wet);
    }
    return g;
  }

  /** One partial: a sine that starts softly (no click) and dies away exponentially. */
  function partial(dest, { f, gain, decay, delay = 0, attack = 0.004, glide = 1 }) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f * glide, t);
    if (glide !== 1) o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setTargetAtTime(0, t + attack, decay / 4);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + attack + decay * 1.6);
  }

  /** The soft contact of the mallet: a very short, filtered breath of noise. */
  function touch(dest, { freq = 2500, gain = 0.03, dur = 0.025, delay = 0 }) {
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = Math.min(9000, freq);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.002);
    g.gain.setTargetAtTime(0, t + 0.002, dur / 3);
    s.connect(bp).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur * 3);
  }

  // D major pentatonic around D5: repeated clicks never clash with each other
  const TAP_NOTES = [587.33, 659.25, 739.99, 880, 987.77];

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = !!on;
      try { localStorage.setItem(KEY, enabled ? "on" : "off"); } catch (_) { /* not remembered */ }
      if (!init()) return;
      if (ctx.state === "suspended") ctx.resume();
      out.gain.setTargetAtTime(enabled ? LEVEL : 0, ctx.currentTime, 0.08);
      if (enabled) setTimeout(() => this.chime(), 60);
    },
    /** A click: a small wooden tap, tuned (soft = an octave lower and quieter, for everyday buttons). */
    drop(pan = 0, soft = false) {
      if (!ready()) return;
      const k = soft ? 0.55 : 1;
      const f = TAP_NOTES[Math.floor(Math.random() * TAP_NOTES.length)] * (soft ? 0.5 : 1);
      const v = voice(pan + r(-0.08, 0.08), soft ? 0.6 : 0.9);
      partial(v, { f, gain: 0.11 * k, decay: soft ? 0.16 : 0.24, glide: 1.012 });
      partial(v, { f: f * 2.0, gain: 0.02 * k, decay: soft ? 0.08 : 0.12 });
      partial(v, { f: f * 3.93, gain: 0.018 * k, decay: 0.05 }); // the wood's bright overtone, gone at once
      touch(v, { freq: f * 4, gain: 0.02 * k });
    },
    /** Moving between steps: a soft breath that rises (or falls), with a quiet glide under it. */
    slide(back = false) {
      if (!ready()) return;
      const t = ctx.currentTime;
      const v = voice(back ? -0.15 : 0.15, 0.8);
      const s = ctx.createBufferSource();
      s.buffer = noise;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 2.5;
      const [a, b] = back ? [2600, 500] : [500, 2600];
      lp.frequency.setValueAtTime(a, t);
      lp.frequency.exponentialRampToValueAtTime(b, t + 0.38);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.035, t + 0.12);
      g.gain.setTargetAtTime(0, t + 0.16, 0.09);
      s.connect(lp).connect(g).connect(v);
      s.start(t, Math.random() * 0.4);
      s.stop(t + 0.7);
      partial(v, { f: back ? 587.33 : 739.99, gain: 0.018, decay: 0.35, delay: 0.1, attack: 0.03, glide: back ? 1.06 : 0.94 });
    },
    /** Something finished well (a render): two bell-like notes a fifth apart, with their room. */
    chime() {
      if (!ready()) return;
      const v = voice(0, 1.4);
      const bell = (f, delay, gain) => {
        partial(v, { f, gain, decay: 1.6, delay, attack: 0.006 });
        partial(v, { f: f * 2.0, gain: gain * 0.35, decay: 0.9, delay, attack: 0.006 });
        partial(v, { f: f * 2.76, gain: gain * 0.16, decay: 0.45, delay, attack: 0.004 });
        partial(v, { f: f * 5.4, gain: gain * 0.05, decay: 0.16, delay, attack: 0.002 });
        touch(v, { freq: f * 3, gain: gain * 0.25, delay });
      };
      bell(659.25, 0, 0.05); // E5
      bell(987.77, 0.11, 0.04); // B5
    }
  };
})();
