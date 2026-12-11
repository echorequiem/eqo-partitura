// playbackEngine.js — timeline (tempo map, fermatas, glow items) and the page-3 preview player.
// CRITICAL: the render engine uses the same getStateAtTime() / getActiveItemsAt(), so preview = video.
import { fxLook, remapStops, trillRate, trillLevel, flowStops } from "./glowFx.js";
export { trillRate, trillLevel, flowStops };

/** MuseScore 4 default for a normal fermata: ×2.0 (short 1.5, long 3.0, very long 4.0). */
export const DEFAULT_FERMATA_STRETCH = 2.0;

/** Seconds the camera takes to glide to where the music jumps (repeats played, form.js). */
const JUMP_GLIDE = 0.4;

// =================================================================================================
// Animated glows: each kind of symbol has its own (glowFx.js), the same in the preview (here) and the video.
// =================================================================================================

const SVG_NS = "http://www.w3.org/2000/svg";
let flowSeq = 0;

function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return [255, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mixRgb = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

function clearFlow(el) {
  const targets = el.matches("path, rect, polygon, text") ? [el] : el.querySelectorAll("path, rect, polygon, text");
  for (const p of targets) { p.style.removeProperty("fill"); p.style.removeProperty("stroke"); }
  if (el._flowGrad) { el._flowGrad.remove(); el._flowGrad = null; }
}

/** Inline look of an element (opacity; its halo and white-hot flash are drawn by _drawGlow) — cleared by clearLook.
 *  1.1.3: no CSS filter any more. A drop-shadow filter on every lit element of the big score drawing was what made
 *  dense passages stutter (measured: 100+ frames over 33 ms in 10 s with it, none without). */
function applyLook(el, look) {
  el.style.opacity = look.alpha >= 0.999 ? "" : look.alpha.toFixed(3);
  el._look = look;
}
function clearLook(el) {
  el.style.opacity = "";
  el._look = null;
}

const GLOW_SHAPES = "path, rect, polygon, polyline, ellipse, circle, line";
const GLOW_OFF = 30000; // the shape is drawn this far off the canvas: only its shadow (the halo) lands on it

/** A lit element's outline for the glow canvas: Path2D per shape, each with its matrix to the score track's
 *  top-left (CSS px), and the beam-part clip if it has one. null: nothing to draw (text: its CSS glow stays). */
function glowGeometry(el, trackRect) {
  const shapes = el.matches(GLOW_SHAPES) ? [el] : [...el.querySelectorAll(GLOW_SHAPES)];
  if (!shapes.length) return null;
  const toTrack = new DOMMatrix([1, 0, 0, 1, -trackRect.left, -trackRect.top]);
  const rel = (node) => {
    const m = node.getScreenCTM && node.getScreenCTM();
    return m ? toTrack.multiply(new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f])) : null;
  };
  const out = { parts: [], clip: null, x0: Infinity, x1: -Infinity };
  for (const sh of shapes) {
    const m = rel(sh);
    if (!m) continue;
    const a = (n) => parseFloat(sh.getAttribute(n)) || 0;
    const p = new Path2D();
    const tag = sh.tagName.toLowerCase();
    if (tag === "path") { const d = sh.getAttribute("d"); if (!d) continue; p.addPath(new Path2D(d)); }
    else if (tag === "rect") p.rect(a("x"), a("y"), a("width"), a("height"));
    else if (tag === "circle") p.ellipse(a("cx"), a("cy"), a("r"), a("r"), 0, 0, Math.PI * 2);
    else if (tag === "ellipse") p.ellipse(a("cx"), a("cy"), a("rx"), a("ry"), 0, 0, Math.PI * 2);
    else if (tag === "line") { p.moveTo(a("x1"), a("y1")); p.lineTo(a("x2"), a("y2")); }
    else {
      const pts = (sh.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
      for (let i = 0; i + 1 < pts.length; i += 2) i ? p.lineTo(pts[i], pts[i + 1]) : p.moveTo(pts[i], pts[i + 1]);
      if (tag === "polygon") p.closePath();
    }
    const fillAttr = sh.getAttribute("fill");
    const strokeAttr = sh.getAttribute("stroke");
    const fill = fillAttr !== "none" && tag !== "line";
    const stroke = !!strokeAttr && strokeAttr !== "none";
    if (!fill && !stroke) continue;
    let b = null;
    try { b = sh.getBoundingClientRect(); } catch (_) { /* not rendered */ }
    if (b) { out.x0 = Math.min(out.x0, b.left - trackRect.left); out.x1 = Math.max(out.x1, b.right - trackRect.left); }
    out.parts.push({ p, m, fill, stroke, lw: parseFloat(sh.getAttribute("stroke-width")) || 1 });
  }
  // a beam's lit part (timelineBuilder beamCopy) shows only inside its clip rectangle
  const clipRef = /url\(#([^)]+)\)/.exec(el.getAttribute("clip-path") || "");
  if (clipRef) {
    const r = el.ownerSVGElement && el.ownerSVGElement.querySelector(`#${CSS.escape(clipRef[1])} rect`);
    const m = rel(el);
    if (r && m) {
      const c = new Path2D();
      c.rect(+r.getAttribute("x"), +r.getAttribute("y"), +r.getAttribute("width"), +r.getAttribute("height"));
      out.clip = { p: c, m };
    }
  }
  return out.parts.length ? out : null;
}

export class PlaybackEngine {
  constructor({ viewportEl, trackEl, onFinish, onPlay, onStop, onTick }) {
    this.viewportEl = viewportEl;
    this.trackEl = trackEl;
    this.onFinish = onFinish;
    this.onPlay = onPlay; // (t) => void, playback started at t (music sync)
    this.onStop = onStop; // () => void
    this.onTick = onTick; // (t) => void, position changed (time display)

    this.baseBpm = 120;
    this.fermataStretch = DEFAULT_FERMATA_STRETCH;
    this.tempoDiamonds = [];
    this.tempoWords = null; // rit. / rall. / accel. / a tempo from the score (setTempoWords)
    this.sync = null; // [{ beat, time }]: the notes follow a recording (core/recordingSync.js), see setSync
    this.steps = [];
    this.timedSteps = [];
    this.totalDuration = 0; // end of the notes
    this.minEnd = 0; // e.g. the end of the music track: playback never stops before it

    this.isPlaying = false;
    this.animationFrameId = null;
    this.startTime = 0;
    this.pausedMs = 0;

    this.items = [];
    this.timedItems = [];
    this.maxItemDuration = 0;
    this._lit = new Map(); // element -> slot currently lit
    this._activeKey = null;

    // CRITICAL: optional master clock () => seconds | null. While the music plays the preview follows it,
    // so notes and music cannot drift apart.
    this.getExternalTime = null;
  }

  /** Playback (and the video) lasts until the later of: the last note, or minEnd (the music's end). */
  get playEnd() {
    return Math.max(this.totalDuration, this.minEnd || 0);
  }

  setMinEnd(seconds) {
    this.minEnd = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    if (this.onTick) this.onTick(this.getTime());
  }

  setBpm(bpm) {
    const val = Number(bpm);
    if (Number.isFinite(val) && val > 0) {
      this.baseBpm = val;
      this._recalculateTimings();
    }
  }

  setFermataStretch(stretch) {
    const val = Number(stretch);
    if (Number.isFinite(val) && val >= 1) {
      this.fermataStretch = val;
      this._recalculateTimings();
    }
  }

  setDiamonds(diamonds) {
    this.tempoDiamonds = [...(diamonds || [])].sort((a, b) => a.xPx - b.xPx);
    this._recalculateTimings();
  }

  /**
   * The notes follow a recording: anchors { beat, time } (time in seconds from the first note, sorted by beat)
   * measured in the music track. Between two anchors the tempo map keeps its shape (fermatas, rit.) but is
   * stretched to land on the next anchor; before the first / after the last the map runs on unchanged.
   * null switches it off.
   */
  setSync(anchors) {
    const list = Array.isArray(anchors)
      ? anchors.filter((a) => a && Number.isFinite(a.beat) && Number.isFinite(a.time)).sort((a, b) => a.beat - b.beat)
      : [];
    const clean = [];
    for (const a of list) {
      const last = clean[clean.length - 1];
      if (last && (a.beat <= last.beat + 1e-6 || a.time <= last.time + 1e-3)) continue;
      clean.push({ beat: a.beat, time: a.time });
    }
    this.sync = clean.length >= 2 ? clean : null;
    this._recalculateTimings();
  }

  /** Gradual tempo changes from the score's words (core/tempoWords.js): { ramps, resets } in beats. */
  setTempoWords(tw) {
    this.tempoWords = tw && (tw.ramps.length || tw.resets.length) ? tw : null;
    this.fermatas = (tw && tw.fermatas) || []; // { beat, weight }: short / long fermatas hold less / more
    this._recalculateTimings();
  }

  /**
   * Tempo factor at a beat from rit. / rall. / accel. (×1 = as written). A ramp goes linearly from the factor
   * before it to (that × its `to`); the result holds until "a tempo" or a tempo diamond (an absolute tempo).
   */
  _factorAt(beat, resetBeats) {
    const tw = this.tempoWords;
    if (!tw) return 1;
    let f = 1;
    let ri = 0;
    const resets = resetBeats;
    for (const r of tw.ramps) {
      if (r.startBeat > beat) break;
      // resets between the previous event and this ramp
      while (ri < resets.length && resets[ri] <= r.startBeat) { f = 1; ri++; }
      const from = f;
      const to = from * r.to;
      if (beat < r.endBeat) {
        while (ri < resets.length && resets[ri] <= beat) { return 1; }
        const p = (beat - r.startBeat) / (r.endBeat - r.startBeat);
        return from + (to - from) * p;
      }
      f = r.restore ? from : to; // MuseScore: back to the old tempo where the line ends
    }
    while (ri < resets.length && resets[ri] <= beat) { f = 1; ri++; }
    return f;
  }

  setSteps(steps) {
    this.steps = steps || [];
    this.items = (steps && steps.items) || [];
    this.keys = (steps && steps.keys) || [];
    this.measures = (steps && steps.measures) || [];
    this._recalculateTimings();
    this.reset();
  }

  /** How long the fermata of this step holds relative to a normal one (its shape in the score; 1 if unknown). */
  _fermataWeight(step, beats) {
    const list = this.fermatas;
    if (!list || !list.length || !(step.fermataBeats > 0)) return 1;
    let w = null;
    for (const f of list) {
      if (f.beat >= step.beat - 1e-6 && f.beat < step.beat + beats - 1e-6) w = Math.max(w === null ? 0 : w, f.weight);
    }
    return w === null ? 1 : w;
  }

  /** Recording sync: maps the tempo map's times through the anchors (piecewise linear between them). */
  _applySync() {
    const base = this.sync.map((a) => this.beatToTime(a.beat));
    const target = this.sync.map((a) => a.time);
    const n = base.length;
    const warp = (x) => {
      if (x <= base[0]) return target[0] + (x - base[0]);
      if (x >= base[n - 1]) return target[n - 1] + (x - base[n - 1]);
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (base[m] <= x) lo = m; else hi = m; }
      const span = base[hi] - base[lo];
      return span > 0 ? target[lo] + ((x - base[lo]) / span) * (target[hi] - target[lo]) : target[lo];
    };
    const shift = warp(this.timedSteps[0].startTime); // the first note stays at 0
    for (const st of this.timedSteps) {
      st.startTime = Math.max(0, warp(st.startTime) - shift);
      st.endTime = Math.max(st.startTime, warp(st.endTime) - shift);
    }
    this.totalDuration = this.timedSteps[this.timedSteps.length - 1].endTime;
  }

  /** Beat position (quarters from the start) → seconds, through the tempo map and fermatas of the steps. */
  beatToTime(beat) {
    const steps = this.timedSteps;
    const n = steps.length;
    if (n === 0) return 0;
    if (beat <= steps[0].beat) return steps[0].startTime;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (steps[mid].beat <= beat) lo = mid;
      else hi = mid - 1;
    }
    const s = steps[lo];
    const p = s.beats > 0 ? Math.min(1, (beat - s.beat) / s.beats) : 1;
    return s.startTime + (s.endTime - s.startTime) * p;
  }

  /** Glow items lit at time t (each note/rest/slur/… for its own duration). Sorted by start. */
  getActiveItemsAt(t) {
    const items = this.timedItems || [];
    const out = [];
    if (!items.length || t < 0 || t >= this.totalDuration) return out;
    // items start in order; anything that could still be lit started after t - maxItemDuration
    let lo = 0;
    let hi = items.length;
    const from = t - this.maxItemDuration;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid].startTime < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < items.length; i++) {
      const it = items[i];
      if (it.startTime > t) break;
      if (t < it.endTime) out.push(it);
    }
    return out;
  }

  /** BPM at strip position x (px from the svg's left edge). */
  getBpmAtX(xPx) {
    let bpm = this.baseBpm;
    for (const d of this.tempoDiamonds) {
      if (xPx >= d.xPx) bpm = d.bpm;
      else break;
    }
    return bpm;
  }

  _recalculateTimings() {
    // keep the same musical position when the tempo changes
    const before = this.totalDuration > 0 ? this.getTime() / this.totalDuration : 0;

    this.timedSteps = [];
    let acc = 0;
    // rit. / accel. from the score: "a tempo" and every tempo diamond (an absolute tempo) end their effect
    let resetBeats = [];
    if (this.tempoWords) {
      resetBeats = [...this.tempoWords.resets];
      for (const d of this.tempoDiamonds) {
        // every time the music passes the diamond (repeats played: once per pass)
        this.steps.forEach((st, i) => {
          const prev = this.steps[i - 1];
          if (st.x >= d.xPx && (!prev || prev.x < d.xPx || prev.jump)) resetBeats.push(st.beat);
        });
      }
      resetBeats.sort((a, b) => a - b);
    }
    this._resetBeats = resetBeats;
    for (const step of this.steps) {
      const bpm = this.getBpmAtX(step.x);
      const beats = step.beats > 0 ? step.beats : 1;
      const held = Math.min(beats, step.fermataBeats || 0);
      let dur;
      if (!this.tempoWords) {
        dur = ((beats + held * (this.fermataStretch - 1) * this._fermataWeight(step, beats)) * 60) / bpm;
      } else {
        // a changing tempo inside the step: add it up in small slices
        const SL = 8;
        dur = 0;
        for (let k = 0; k < SL; k++) {
          const f = this._factorAt(step.beat + ((k + 0.5) / SL) * beats, resetBeats);
          dur += ((beats / SL) * 60) / (bpm * f);
        }
        if (held > 0) dur += (held * (this.fermataStretch - 1) * this._fermataWeight(step, beats) * 60) / (bpm * this._factorAt(step.beat + beats, resetBeats));
      }
      this.timedSteps.push({ ...step, startTime: acc, endTime: acc + dur });
      acc += dur;
    }
    this.totalDuration = acc;
    if (this.sync && this.timedSteps.length) { this._applySync(); acc = this.totalDuration; }

    // glow items in seconds
    this.timedItems = (this.items || []).map((it) => {
      const startTime = this.beatToTime(it.startBeat);
      const endTime = Math.min(acc, Math.max(startTime + 0.02, this.beatToTime(it.endBeat)));
      const out = { ...it, startTime, endTime };
      if (it.fx === "trill") {
        const r = it.rects[0];
        out.trillRate = trillRate(this.getBpmAtX(r ? r.x + r.w / 2 : 0));
      }
      return out;
    }).sort((a, b) => a.startTime - b.startTime);
    this.maxItemDuration = this.timedItems.reduce((m, it) => Math.max(m, it.endTime - it.startTime), 0);
    // note heads in time order (info overlay: notes played so far / total)
    const onsets = this.timedItems.filter((it) => it.noteCount > 0);
    this._noteTimes = onsets.map((it) => it.startTime);
    this._noteCum = [];
    let sum = 0;
    for (const it of onsets) { sum += it.noteCount; this._noteCum.push(sum); }
    this.totalNotes = sum;
    // keyboard view: each key held for its note, let go a moment early so a repeated note is seen again
    this.timedKeys = (this.keys || []).map((k) => {
      const startTime = this.beatToTime(k.beat);
      const end = Math.min(acc, this.beatToTime(k.endBeat));
      return { midi: k.midi, slot: k.slot, beat: k.beat, startTime, endTime: Math.max(startTime + 0.04, end - Math.min(0.05, (end - startTime) * 0.15)) };
    }).sort((a, b) => a.startTime - b.startTime);
    this.maxKeyDuration = this.timedKeys.reduce((m, k) => Math.max(m, k.endTime - k.startTime), 0);
    let kLo = Infinity;
    let kHi = -Infinity;
    for (const k of this.timedKeys) { kLo = Math.min(kLo, k.midi); kHi = Math.max(kHi, k.midi); }
    this.keyRange = Number.isFinite(kLo) ? { lo: kLo, hi: kHi } : null;
    this._activeKey = null; // force a refresh of the lit elements

    if (!this.isPlaying && before > 0) this.pausedMs = before * acc * 1000;
    if (this.onTick) this.onTick(this.getTime());
  }

  /**
   * Speed (note heads per second) at time t: the notes struck in the last whole second of the music —
   * from second k−1 to k, where k is the whole seconds played so far (0 in the first second). It changes once a
   * second and is a plain count: every note head struck counts once (each note of a chord, both hands; a tied
   * note only where it is struck, rests not at all).
   */
  speedAt(t) {
    const k = Math.floor(t + 1e-6);
    if (k < 1) return 0;
    const before = (x) => this.notesPlayedAt(x - 2e-6); // struck before x
    return before(k) - before(k - 1);
  }

  /** Keys down at time t: Map midi → staff slot (keyboard view). */
  keysAt(t) {
    const keys = this.timedKeys || [];
    const out = new Map();
    if (!keys.length || t < 0) return out;
    let lo = 0;
    let hi = keys.length;
    const from = t - (this.maxKeyDuration || 0);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid].startTime < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < keys.length; i++) {
      const k = keys[i];
      if (k.startTime > t) break;
      if (t < k.endTime) out.set(k.midi, k.slot);
    }
    return out;
  }

  /** Note heads that have sounded by time t (chord notes each count). */
  notesPlayedAt(t) {
    const times = this._noteTimes || [];
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= t + 1e-6) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 ? this._noteCum[lo - 1] : 0;
  }

  /** Tempo (quarter BPM) heard at time t: diamonds and the score's rit. / accel. included. */
  tempoAt(t) {
    const st = this.getStateAtTime(Math.max(0, t));
    const s = st.step;
    if (!s) return this.baseBpm;
    const span = s.endTime - s.startTime;
    const p = span > 0 ? Math.min(1, Math.max(0, (t - s.startTime) / span)) : 0;
    const f = this.tempoWords ? this._factorAt(s.beat + p * (s.beats || 0), this._resetBeats || []) : 1;
    return this.getBpmAtX(s.x) * f;
  }

  /** State at time t (s): strip x under the playhead (linear between notes) and the current step. */
  getStateAtTime(t) {
    const steps = this.timedSteps;
    const n = steps.length;
    if (n === 0) return { x: 0, index: -1, step: null, active: false };

    if (t <= 0) return { x: steps[0].x, index: 0, step: steps[0], active: true };
    if (t >= this.totalDuration) return { x: steps[n - 1].x, index: n - 1, step: steps[n - 1], active: false };

    const lo = this._indexAtTime(t);
    const cur = steps[lo];
    const next = steps[lo + 1];
    let x = cur.x;
    if (next) {
      const span = cur.endTime - cur.startTime;
      const p = span > 0 ? Math.max(0, Math.min(1, (t - cur.startTime) / span)) : 1;
      if (cur.jump) {
        // the music jumps (a repeat, an ending skipped, D.C. / D.S. / Coda): the camera stays on the last note,
        // then glides to where the music goes on in the last moment of it (eased)
        const g = Math.min(JUMP_GLIDE, span * 0.45);
        const q = g > 0 ? Math.max(0, Math.min(1, (t - (cur.endTime - g)) / g)) : 1;
        const e = q * q * (3 - 2 * q);
        x = cur.x + (next.x - cur.x) * e;
      } else {
        x = cur.x + (next.x - cur.x) * p;
      }
    }
    return { x, index: lo, step: cur, active: true };
  }

  /** Largest step index with startTime <= t (binary search). */
  _indexAtTime(t) {
    const steps = this.timedSteps;
    let lo = 0;
    let hi = steps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (steps[mid].startTime <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /**
   * Inverse of getStateAtTime: time at strip position x. With repeats played a bar comes more than once: the
   * time nearest to `near` (default: now) is taken.
   */
  getTimeAtX(x, near = this.getTime()) {
    const steps = this.timedSteps;
    const n = steps.length;
    if (n === 0) return 0;
    if (x <= steps[0].x) return 0;
    let best = null;
    for (let i = 0; i < n - 1; i++) {
      const a = steps[i];
      const b = steps[i + 1];
      if (a.jump || !(x >= a.x && x < b.x)) continue;
      const p = b.x > a.x ? (x - a.x) / (b.x - a.x) : 0;
      const t = a.startTime + (a.endTime - a.startTime) * Math.max(0, Math.min(1, p));
      if (best === null || Math.abs(t - near) < Math.abs(best - near)) best = t;
    }
    if (best !== null) return best;
    // right of a segment's last note (or of the very last one)
    let last = null;
    for (const st of steps) if (st.x <= x && (last === null || Math.abs(st.startTime - near) < Math.abs(last.startTime - near))) last = st;
    return last ? last.startTime : steps[n - 1].startTime;
  }

  /** Start time of the previous / next note (arrow keys). */
  getNeighbourStepTime(t, direction) {
    const steps = this.timedSteps;
    if (steps.length === 0) return 0;
    const i = this._indexAtTime(Math.min(Math.max(t, 0), this.totalDuration));
    if (direction > 0) return i + 1 < steps.length ? steps[i + 1].startTime : steps[i].startTime;
    // back: first to the start of the current note, then to the previous one
    if (t - steps[i].startTime > 0.05) return steps[i].startTime;
    return i > 0 ? steps[i - 1].startTime : 0;
  }

  start() {
    if (this.isPlaying || this.timedSteps.length === 0) return;
    if (this.pausedMs / 1000 >= this.playEnd - 1e-3) this.pausedMs = 0; // at the end: from the start
    this.isPlaying = true;
    this.startTime = performance.now() - this.pausedMs;
    if (this.onPlay) this.onPlay(this.pausedMs / 1000);
    this._loop();
  }

  /** Current playback time (s). */
  getTime() {
    return this.isPlaying ? (performance.now() - this.startTime) / 1000 : this.pausedMs / 1000;
  }

  /** Jumps to t (s); keeps playing if playing. opts.silent: don't resync the music (while dragging the seek bar). */
  seek(t, { silent = false } = {}) {
    if (this.timedSteps.length === 0) return;
    const tt = Math.min(Math.max(0, Number(t) || 0), this.playEnd);
    if (this.isPlaying) {
      this.startTime = performance.now() - tt * 1000;
      if (!silent && this.onPlay) this.onPlay(tt);
    } else {
      this.pausedMs = tt * 1000;
      const state = this.getStateAtTime(tt);
      this._scrollToX(state.x);
      this._showAt(tt > 0 ? tt : -1);
    }
    if (this.onTick) this.onTick(tt);
  }

  stop() {
    const wasPlaying = this.isPlaying;
    if (this.isPlaying) {
      this.pausedMs = performance.now() - this.startTime; // keep the position only while playing
    }
    this.isPlaying = false;
    if (wasPlaying && this.onStop) this.onStop();
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  reset() {
    this.stop();
    this.pausedMs = 0;
    this._showAt(-1);
    this._scrollToX(this.timedSteps.length > 0 ? this.timedSteps[0].x : 0);
    if (this.onTick) this.onTick(0);
  }

  _loop() {
    if (!this.isPlaying) return;
    const now = performance.now();
    let t = (now - this.startTime) / 1000;
    if (this.getExternalTime) {
      const ext = this.getExternalTime();
      if (Number.isFinite(ext)) {
        t = ext;
        this.startTime = now - t * 1000; // keep the wall clock aligned for when the music stops/ends
      }
    }

    if (t >= this.playEnd) {
      const last = this.timedSteps[this.timedSteps.length - 1];
      if (last) this._scrollToX(last.x);
      this._showAt(-1);
      this.isPlaying = false;
      this.pausedMs = this.playEnd * 1000;
      this.animationFrameId = null;
      if (this.onTick) this.onTick(this.playEnd);
      if (this.onStop) this.onStop();
      if (this.onFinish) this.onFinish();
      return;
    }

    const state = this.getStateAtTime(t);
    this._scrollToX(state.x);
    this._showAt(t);
    if (this.onTick) this.onTick(t);
    this.animationFrameId = requestAnimationFrame(() => this._loop());
  }

  /** Lights the elements of the items active at t (t < 0: none); only changes touch the DOM. */
  _showAt(t) {
    const active = t >= 0 ? this.getActiveItemsAt(t) : [];
    this._applyFx(active, t); // animated glows change every frame
    const key = active.length ? active.map((it) => it.startTime + ":" + it.endTime).join("|") : "";
    if (key === this._activeKey) { this._drawGlow(); return; }
    this._activeKey = key;

    const next = new Map();
    for (const it of active) for (const el of it.elements) if (!next.has(el)) next.set(el, it.slot);
    for (const [el, slot] of this._lit) {
      if (next.get(el) !== slot) el.classList.remove("note-active", "glow-b");
    }
    for (const [el, slot] of next) {
      if (this._lit.get(el) === slot) continue;
      el.classList.add("note-active");
      el.classList.toggle("glow-b", slot === 1);
    }
    this._lit = next;
    this._drawGlow();
  }

  /** The halo of the lit notes, as the video draws it (a blurred shadow of each shape in its staff's colour),
   *  on one canvas behind the score — instead of a CSS filter on each element. Also called when the score moves. */
  _drawGlow() {
    let cv = this._glowCanvas;
    if (!cv || !cv.isConnected) {
      cv = this._glowCanvas = document.createElement("canvas");
      cv.className = "glow-canvas";
      this.trackEl.before(cv);
      this._glowGeo = new WeakMap();
    }
    const vw = this.viewportEl.clientWidth;
    const vh = this.viewportEl.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(vw * dpr));
    const H = Math.max(1, Math.round(vh * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!this._lit.size) return;
    const vr = this.viewportEl.getBoundingClientRect();
    const tr = this.trackEl.getBoundingClientRect();
    // a new layout (zoom, size, a new score): outlines measured again
    const key = `${Math.round(tr.width)}x${Math.round(tr.height)}|${vw}x${vh}`;
    if (key !== this._glowKey) { this._glowKey = key; this._glowGeo = new WeakMap(); }
    const now = performance.now();
    if (!this._glowColors || now - this._glowColorsAt > 400) {
      const cs = getComputedStyle(document.documentElement);
      const c1 = cs.getPropertyValue("--active-note-color").trim() || "#ff0000";
      this._glowColors = [c1, cs.getPropertyValue("--active-note-color-2").trim() || c1];
      this._glowColorsAt = now;
    }
    const ox = tr.left - vr.left;
    const oy = tr.top - vr.top;
    const shade = (g, color, blur, alpha) => {
      if (g.clip) {
        const c = g.clip.m;
        ctx.save();
        ctx.setTransform(dpr * c.a, dpr * c.b, dpr * c.c, dpr * c.d, dpr * (c.e + ox), dpr * (c.f + oy));
        ctx.clip(g.clip.p);
      }
      ctx.globalAlpha = alpha;
      ctx.shadowColor = color;
      ctx.shadowBlur = blur * dpr;
      ctx.shadowOffsetX = GLOW_OFF;
      for (const part of g.parts) {
        const m = part.m;
        ctx.setTransform(dpr * m.a, dpr * m.b, dpr * m.c, dpr * m.d, dpr * (m.e + ox) - GLOW_OFF, dpr * (m.f + oy));
        if (part.fill) ctx.fill(part.p);
        if (part.stroke) { ctx.lineWidth = part.lw; ctx.stroke(part.p); }
      }
      if (g.clip) ctx.restore();
    };
    ctx.fillStyle = "#000";
    ctx.strokeStyle = "#000";
    for (const [el, slot] of this._lit) {
      let g = this._glowGeo.get(el);
      if (g === undefined) {
        g = glowGeometry(el, tr);
        this._glowGeo.set(el, g);
        el.classList.toggle("glow-css", !g); // text: the CSS halo stays (few elements)
      }
      if (!g || g.x1 + ox < -40 || g.x0 + ox > vw + 40) continue;
      const look = el._look;
      const alpha = look ? look.alpha : 1;
      if (!(alpha > 0.01)) continue;
      shade(g, this._glowColors[slot === 1 ? 1 : 0], 6 * ((look && look.glow) || 1), alpha);
      const fl = (look && look.flash) || 0;
      if (fl > 0.02) shade(g, "rgba(255,255,255,0.9)", 1.5 + 3 * fl, alpha * fl);
    }
    ctx.globalAlpha = 1;
    ctx.shadowColor = "transparent";
  }

  /** Each lit item's own animated glow (glowFx.fxLook): a look (opacity / halo / flash) or a moving fill. */
  _applyFx(active, t) {
    if (!this._fxEls) this._fxEls = new Map(); // element -> "look" | "flow"
    const now = new Map();
    let x = null;
    let colors = null;
    const dark = this.viewportEl.classList.contains("dark-anim-theme");
    for (const it of active) {
      if (!it.fx) continue;
      if (x === null) x = this.getStateAtTime(t).x;
      const look = fxLook(it, t, x);
      if (!look) continue;
      if (look.flow) {
        if (!colors) {
          const cs = getComputedStyle(document.documentElement);
          const c1 = cs.getPropertyValue("--active-note-color").trim() || "#ff0000";
          colors = [c1, cs.getPropertyValue("--active-note-color-2").trim() || c1];
        }
        const flow = look.flow;
        const vertical = flow.axis === "y";
        it.elements.forEach((el, i) => {
          const r = it.rects[i];
          // the stops are over the whole item; each element's gradient covers only its own box
          const own = r ? remapStops(flow, vertical ? r.y : r.x, vertical ? r.h : r.w) : flow;
          this._paintFlow(el, { stops: own.stops, crest: own.crest, vertical }, colors[it.slot === 1 ? 1 : 0], dark ? "#ffffff" : "#000000");
          now.set(el, "flow");
        });
      } else {
        for (const el of it.elements) { applyLook(el, look); now.set(el, "look"); }
      }
    }
    for (const [el, kind] of this._fxEls) {
      if (now.get(el) === kind) continue;
      if (kind === "look") clearLook(el);
      else clearFlow(el);
    }
    this._fxEls = now;
  }

  _paintFlow(el, flow, glow, base) {
    const svg = el.ownerSVGElement || el.closest("svg");
    if (!svg) return;
    let grad = el._flowGrad;
    if (!grad || !grad.isConnected) {
      let defs = svg.querySelector("defs.echo-fx");
      if (!defs) {
        defs = document.createElementNS(SVG_NS, "defs");
        defs.setAttribute("class", "echo-fx");
        svg.prepend(defs);
      }
      grad = document.createElementNS(SVG_NS, "linearGradient");
      grad.id = "echo-flow-" + ++flowSeq;
      defs.append(grad);
      el._flowGrad = grad;
    }
    // left → right, or bottom → top (an arpeggio climbs). In the element's own user space: a gradient over the
    // bounding box (the default) is not drawn at all on a box with no height — a straight rit. / 8va / pedal line
    // vanished while it was lit.
    if (!el._flowBox) {
      let b = null;
      try { b = el.getBBox(); } catch (_) { /* not rendered */ }
      el._flowBox = b && (b.width > 0 || b.height > 0) ? { x: b.x, y: b.y, w: b.width, h: b.height } : { x: 0, y: 0, w: 1, h: 1 };
    }
    const fb = el._flowBox;
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    grad.setAttribute("x1", String(fb.x)); grad.setAttribute("x2", String(flow.vertical ? fb.x : fb.x + Math.max(fb.w, 1e-3)));
    grad.setAttribute("y1", String(flow.vertical ? fb.y + Math.max(fb.h, 1e-3) : fb.y)); grad.setAttribute("y2", String(fb.y));
    const g = hexRgb(glow);
    const b = hexRgb(base);
    const crest = mixRgb(g, [255, 255, 255], 0.45);
    const html = [];
    const stop = (o, rgb) => html.push(`<stop offset="${(o * 100).toFixed(2)}%" stop-color="rgb(${rgb.map(Math.round).join(",")})"/>`);
    // offsets of a vertical flow count from the bottom (gradient y1 = 1)
    for (const [o, level] of flow.stops) {
      if (flow.crest >= 0 && Math.abs(o - flow.crest) < 1e-9) stop(o, crest);
      else stop(o, mixRgb(b, g, level));
    }
    grad.innerHTML = html.join("");
    const url = `url(#${grad.id})`;
    const targets = el.matches("path, rect, polygon, text") ? [el] : el.querySelectorAll("path, rect, polygon, text");
    for (const p of targets) {
      // CRITICAL: inline !important is needed to win over the .note-active fill rule
      if (p.getAttribute("fill") !== "none") p.style.setProperty("fill", url, "important");
      if (p.getAttribute("stroke") && p.getAttribute("stroke") !== "none") p.style.setProperty("stroke", url, "important");
    }
  }

  _scrollToX(noteX) {
    const viewportCenter = this.viewportEl.clientWidth / 2;
    const translateX = viewportCenter - noteX;
    this.trackEl.style.transform = `translate(${translateX}px, -50%)`;
    this.trackEl.dataset.currentX = String(translateX);
    if (!this.isPlaying && this._lit.size) this._drawGlow(); // paused and moved: the halos move along
  }
}
