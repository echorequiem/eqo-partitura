// glowFx.js — how each kind of symbol glows. Shared by the preview (DOM, playbackEngine) and the video (canvas,
// renderEngine): both ask fxLook() and draw what it says, so the preview and the video look the same.
//
// An item's fx (timelineBuilder) → its look at time t:
//   { alpha, glow, flash }  alpha 0…1, glow = size of the halo (×), flash = a white-hot burst 0…1
//   { flow }                a lit part that moves along the symbol (stops over its width, or its height)
//
//   trill    notes shimmer at a real trill speed               flow     slurs / ties fill like running water
//   sweep    hairpins, cresc. / dim. lines, pedals, 8va, text lines: the light runs along with the playhead
//            (rit. lines: slow, long ripples that slow down; accel.: quick, short ones; pedals: no ripples)
//   breath   fermata: the glow swells and settles over the hold
//   impact   dynamics: loud ones strike with a flash as big as the dynamic, soft ones bloom in gently
//   punch    accents, marcato, sfz-like marks: a short hard strike
//   pop      staccato, staccatissimo, spiccato: a quick spark that dies away (short notes)
//   wiggle   mordents, turns, shakes: a pulse for each note of the ornament
//   tremolo  a fast flicker
//   arpeggio the light climbs the wavy line from the bottom note to the top one
//   glint    tempo marks, words, metronome marks: a shine passes over the text once
//   beacon   segno, coda, D.C. / D.S. / Fine, rehearsal marks: a slow lighthouse pulse
//   exhale   breath marks, caesuras: the glow fades out like a breath let go
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Trill notes per second at a tempo: 32nd notes, kept in the range players actually trill at. */
export const trillRate = (bpm) => Math.min(14, Math.max(6, (8 * bpm) / 60));

/** Glow strength 0…1 of a trill item at t: bright on the main note, dim on the upper one, steady at the end. */
export function trillLevel(it, t) {
  const dt = t - it.startTime;
  const dur = it.endTime - it.startTime;
  if (dt < 0.06 || dt > dur * 0.92) return 1; // clear start, resolved ending
  const wave = 0.5 + 0.5 * Math.cos(Math.PI * it.trillRate * dt); // one bright pulse per main/upper pair
  return 0.3 + 0.7 * Math.pow(wave, 1.6);
}

const FLOW_WAVE = 30; // px (score layout), ripple wavelength
const FLOW_SPEED = 55; // px/s, ripples run with the music

/** Span of an item's boxes (svg-relative CSS px). */
function span(it) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of it.rects) {
    x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w);
    y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y + r.h);
  }
  return { x0, w: x1 - x0, y0, h: y1 - y0 };
}

/**
 * Water-like fill of a slur / tie / line at playhead x (score px) and time t.
 * -> { x0, w, stops: [offset 0…1, level 0…1][], crest: offset } | null. Level 0 = unlit, 1 = full glow.
 * wave: { len, speed, amp } of the ripples behind the front (amp 0 = an even light).
 */
export function flowStops(it, x, t, wave = null) {
  const { x0, w } = span(it);
  if (!(w > 0)) return null;
  const len = (wave && wave.len) || FLOW_WAVE;
  const amp = wave && wave.amp !== undefined ? wave.amp : 0.22;
  let phase = t * ((wave && wave.speed) || FLOW_SPEED);
  // rit.: the ripples slow down along the line; accel.: they speed up (phase = ∫ speed dt over the item)
  if (wave && wave.mode) {
    const dt = Math.max(0, t - it.startTime);
    const s0 = wave.speed || FLOW_SPEED, k = wave.k || 0.5;
    phase = wave.mode === "rit" ? (s0 * Math.log(1 + k * dt)) / k : s0 * (dt + (k * dt * dt) / 2);
  }
  const front = clamp01((x - x0) / w + 6 / w); // slightly ahead of the playhead
  if (front >= 1 && !(amp > 0 && wave)) return { x0, w, stops: [[0, 1], [1, 1]], crest: -1 };
  const feather = Math.min(0.3, Math.max(16 / w, 0.05));
  const head = Math.max(0, Math.min(1, front - feather / 2));
  const stops = [];
  const step = Math.max(len / 6, w / 48) / w; // ≤ ~50 stops
  for (let o = 0; o < head; o += step) {
    const px = o * w;
    stops.push([o, 1 - amp + amp * (0.5 + 0.5 * Math.sin((2 * Math.PI * (px - phase)) / len))]);
  }
  stops.push([head, 1]);
  if (front < 1) {
    stops.push([Math.min(1, front + feather / 2), 0]);
    if (front + feather / 2 < 1) stops.push([1, 0]);
  } else if (head < 1) stops.push([1, 1]);
  return { x0, w, stops, crest: front < 1 ? head : -1 };
}

/** A shine that passes over the symbol once (dur s), then a steady glow. */
function glintStops(it, t, dur = 0.65) {
  const { x0, w } = span(it);
  const p = (t - it.startTime) / dur;
  if (!(w > 0) || p >= 1 || p < 0) return null;
  const c = -0.1 + p * 1.2;
  const stops = [[0, 1]];
  if (c - 0.12 > 0) stops.push([c - 0.12, 1]);
  if (c > 0 && c < 1) stops.push([c, 1]);
  if (c + 0.12 < 1) stops.push([c + 0.12, 1]);
  stops.push([1, 1]);
  return { x0, w, stops, crest: c > 0 && c < 1 ? c : -1, wide: true };
}

/** An arpeggio: the light climbs from the bottom note to the top one. */
function climbStops(it, t) {
  const { x0, w, y0, h } = span(it);
  const d = it.endTime - it.startTime;
  const T = Math.min(0.4, d * 0.6);
  const front = clamp01((t - it.startTime) / T);
  if (front >= 1 || !(h > 0)) return null;
  const f = 0.12;
  const stops = [[0, 1], [Math.max(0, front - f / 2), 1], [Math.min(1, front + f / 2), 0], [1, 0]];
  return { x0, w, y0, h, axis: "y", stops, crest: Math.max(0, front - f / 2) };
}

/** Loudness of a dynamic 0…1 (ppp … fff, sfz …). */
export function dynamicLevel(text) {
  const s = String(text || "").trim().toLowerCase();
  if (!s) return 0.5;
  if (/^(s|r)?f+z|^sf|^rf|^fz/.test(s)) return 0.95; // sfz, sffz, rfz, fz: accents
  const f = (s.match(/f/g) || []).length;
  const p = (s.match(/p/g) || []).length;
  if (/^fp|^pf/.test(s)) return 0.7;
  if (f && !p) return Math.min(1, 0.55 + 0.15 * f);
  if (p && !f) return Math.max(0.1, 0.45 - 0.1 * p);
  if (s.startsWith("m")) return s.includes("f") ? 0.55 : 0.42;
  return 0.5;
}

/**
 * The look of an animated item at time t (seconds); x = the playhead's x in the score (CSS px).
 * @returns {null | { alpha, glow, flash } | { flow }}
 */
export function fxLook(it, t, x) {
  const dt = Math.max(0, t - it.startTime);
  const d = Math.max(0.02, it.endTime - it.startTime);
  const p = clamp01(dt / d);
  switch (it.fx) {
    case "trill": return { alpha: trillLevel(it, t), glow: 1, flash: 0 };
    case "flow": { const f = flowStops(it, x, t); return f ? { flow: f } : null; }
    case "sweep": { const f = flowStops(it, x, t, it.wave || null); return f ? { flow: f } : null; }
    case "glint": { const f = glintStops(it, t); return f ? { flow: f } : null; }
    case "arpeggio": { const f = climbStops(it, t); return f ? { flow: f } : null; }
    case "breath": {
      const s = Math.sin(Math.PI * p);
      return { alpha: 1, glow: 1 + 1.6 * s, flash: 0.22 * s };
    }
    case "impact": {
      const s = it.level ?? 0.5;
      if (s >= 0.5) {
        const e = Math.exp(-dt / 0.22);
        return { alpha: 1, glow: 1 + 2.4 * s * Math.exp(-dt / 0.4), flash: s * e };
      }
      const b = clamp01(dt / 0.45);
      return { alpha: 0.3 + 0.7 * b, glow: 0.6 + 0.5 * b, flash: 0 };
    }
    case "punch": return { alpha: 1, glow: 1 + 2.5 * Math.exp(-dt / 0.14), flash: 0.9 * Math.exp(-dt / 0.1) };
    case "pop": {
      const a = dt < 0.09 ? 1 : Math.max(0.35, 1 - ((dt - 0.09) / 0.35) * 0.65);
      return { alpha: a, glow: 1 + 0.9 * Math.exp(-dt / 0.08), flash: 0.5 * Math.exp(-dt / 0.06) };
    }
    case "wiggle": {
      const n = it.pulses || 3;
      const T = Math.min(d * 0.8, 0.11 * n * 2);
      if (dt >= T) return { alpha: 1, glow: 1, flash: 0 };
      return { alpha: 0.4 + 0.6 * Math.abs(Math.cos((Math.PI * n * dt) / T)), glow: 1.3, flash: 0 };
    }
    case "tremolo": return { alpha: 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(2 * Math.PI * 13 * dt)), glow: 1.1, flash: 0 };
    case "beacon": {
      const s = 0.5 - 0.5 * Math.cos((2 * Math.PI * dt) / 1.1);
      return { alpha: 1, glow: 1 + 1.1 * s, flash: 0.18 * s };
    }
    case "exhale": return { alpha: 1 - 0.6 * p, glow: 1.5 - 0.8 * p, flash: 0 };
    default: return null;
  }
}

/** Stops of a flow, seen from one element of the item (x / w of that element, same units). */
export function remapStops(flow, ex, ew) {
  const axis0 = flow.axis === "y" ? flow.y0 : flow.x0;
  const size = flow.axis === "y" ? flow.h : flow.w;
  if (!(ew > 0) || !(size > 0)) return { stops: flow.stops, crest: flow.crest };
  const level = (o) => {
    const s = flow.stops;
    if (o <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (o <= s[i][0]) {
        const [a, la] = s[i - 1], [b, lb] = s[i];
        return b > a ? la + ((lb - la) * (o - a)) / (b - a) : lb;
      }
    }
    return s[s.length - 1][1];
  };
  const toLocal = (o) => (axis0 + o * size - ex) / ew;
  const toUnion = (l) => (ex + l * ew - axis0) / size;
  const out = [[0, level(toUnion(0))]];
  for (const [o] of flow.stops) { const l = toLocal(o); if (l > 0 && l < 1) out.push([l, level(o)]); }
  out.push([1, level(toUnion(1))]);
  const c = flow.crest >= 0 ? toLocal(flow.crest) : -1;
  return { stops: out, crest: c >= 0 && c <= 1 ? c : -1 };
}
