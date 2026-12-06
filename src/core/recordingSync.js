// recordingSync.js — compares the score's timing with a recording of it (the music track) and finds where and why
// they drift apart; can then make the notes follow the recording (PlaybackEngine.setSync).
//
// How: the recording is turned into a semitone spectrogram (8 kHz, 20 ms frames). For every chord / note the score
// plays, "how strongly do exactly these pitches start here?" is measured around the time the app expects it, and
// a dynamic-programming path picks, note after note, the onsets that fit best while the tempo changes smoothly.
// Two passes: a wide search (drift of many seconds) and a fine one around the first path.

const SR = 8000;
const N = 1024; // FFT size (7.8 Hz bins, 128 ms window: short enough for fast runs)
const HOP = 160; // 20 ms
const FPS = SR / HOP;
const MIDI_LO = 21;
const MIDI_HI = 107; // 3951 Hz: below Nyquist
const NB = MIDI_HI - MIDI_LO + 1;

const sleep0 = () => new Promise((r) => setTimeout(r, 0));

/** Mono at 8 kHz (box filter + linear pick). */
function toMono8k(buffer) {
  const sr = buffer.sampleRate;
  const len = buffer.length;
  const ch = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) ch.push(buffer.getChannelData(c));
  const ratio = sr / SR;
  // N/2 zeros in front: frame f is centred on f × HOP (time f / FPS)
  const pad = N / 2;
  const outLen = Math.floor(len / ratio);
  const out = new Float32Array(outLen + pad);
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.min(len, Math.max(a + 1, Math.floor((i + 1) * ratio)));
    let s = 0;
    for (const d of ch) for (let k = a; k < b; k++) s += d[k];
    out[i + pad] = s / ((b - a) * ch.length);
  }
  return out;
}

/** In-place radix-2 complex FFT (re, im of length n). */
function makeFft(n) {
  const levels = Math.log2(n) | 0;
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let x = i, r = 0; for (let k = 0; k < levels; k++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const tr = re[b] * cos[k] + im[b] * sin[k];
          const ti = -re[b] * sin[k] + im[b] * cos[k];
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
  };
}

/** Log semitone-band energies per frame (frames × NB) and a broadband onset curve. */
async function spectrogram(x, onProgress) {
  const frames = Math.max(0, Math.floor((x.length - N) / HOP) + 1);
  const bands = new Float32Array(frames * NB);
  const flux = new Float32Array(frames);
  const fft = makeFft(N);
  const re = new Float64Array(N), im = new Float64Array(N);
  const win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  // which bins make up each semitone band
  const lo = new Int32Array(NB), hi = new Int32Array(NB);
  for (let k = 0; k < NB; k++) {
    const f = 440 * Math.pow(2, (MIDI_LO + k - 69) / 12);
    const a = Math.round((f * Math.pow(2, -0.5 / 12) * N) / SR);
    const b = Math.round((f * Math.pow(2, 0.5 / 12) * N) / SR);
    lo[k] = Math.max(1, Math.min(a, Math.round((f * N) / SR)));
    hi[k] = Math.max(lo[k], b);
  }
  const prevMag = new Float32Array(N / 2);
  for (let f = 0; f < frames; f++) {
    const o = f * HOP;
    for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; }
    fft(re, im);
    let fl = 0;
    for (let b = 1; b < N / 2; b++) {
      const m = Math.log1p(1000 * Math.sqrt(re[b] * re[b] + im[b] * im[b]));
      const d = m - prevMag[b];
      if (d > 0) fl += d;
      prevMag[b] = m;
    }
    flux[f] = fl;
    const row = f * NB;
    for (let k = 0; k < NB; k++) {
      let e = 0;
      for (let b = lo[k]; b <= hi[k]; b++) e += re[b] * re[b] + im[b] * im[b];
      bands[row + k] = Math.log1p(1e4 * e / (hi[k] - lo[k] + 1));
    }
    if ((f & 255) === 0) { if (onProgress) onProgress(0.7 * (f / frames)); await sleep0(); }
  }
  return { frames, bands, flux };
}

/** The notes the score plays, grouped into events (one per chord), in engine time. */
function scoreEvents(engine) {
  const keys = [...(engine.timedKeys || [])].sort((a, b) => a.startTime - b.startTime);
  const ev = [];
  for (const k of keys) {
    const last = ev[ev.length - 1];
    if (last && k.startTime - last.t < 0.015) { if (!last.midis.includes(k.midi)) last.midis.push(k.midi); continue; }
    ev.push({ t: k.startTime, beat: k.beat, midis: [k.midi] });
  }
  return ev;
}

/**
 * @param {AudioBuffer} buffer   the music track
 * @param {PlaybackEngine} engine with the score loaded (no sync applied)
 * @param {number} offset         the track's offset (audioTime = engineTime - offset)
 * @returns {Promise<object>} report (see bottom)
 */
export async function analyzeRecording(buffer, engine, offset = 0, onProgress) {
  const events = scoreEvents(engine);
  if (events.length < 8) return { ok: false, reason: "few-notes" };
  const x = toMono8k(buffer);
  const { frames, bands, flux } = await spectrogram(x, onProgress);
  if (frames < 50) return { ok: false, reason: "short" };

  // onset strength per band: rise over the two frames before
  const nov = new Float32Array(frames * NB);
  for (let f = 2; f < frames; f++) {
    for (let k = 0; k < NB; k++) {
      const v = bands[f * NB + k] - Math.max(bands[(f - 1) * NB + k], bands[(f - 2) * NB + k]);
      nov[f * NB + k] = v > 0 ? v : 0;
    }
  }
  let fluxMed = [...flux].sort((a, b) => a - b)[frames >> 1] || 1;
  if (!(fluxMed > 0)) fluxMed = 1;
  const band = (m) => Math.min(NB - 1, Math.max(0, m - MIDI_LO));
  const evScore = (e, f) => {
    if (f < 2 || f >= frames) return 0;
    let s = 0;
    for (const m of e.midis) {
      const r = f * NB;
      s += nov[r + band(m)] + 0.6 * (m + 12 <= MIDI_HI ? nov[r + band(m + 12)] : 0) + 0.4 * (m + 19 <= MIDI_HI ? nov[r + band(m + 19)] : 0);
    }
    s /= Math.sqrt(e.midis.length);
    return s + 0.15 * Math.min(4, flux[f] / fluxMed);
  };
  const frameOf = (engineT) => Math.round((engineT - offset) * FPS);
  const timeOf = (f) => f / FPS + offset; // frame -> engine time

  // candidate onsets for each event: the strongest local peaks in its window
  const candidates = (centerFn, halfFn, K) => events.map((e, i) => {
    const c = centerFn(i), h = halfFn(i);
    const a = Math.max(2, Math.floor(c - h)), b = Math.min(frames - 2, Math.ceil(c + h));
    const vals = [];
    let prev = evScore(e, a - 1), cur = evScore(e, a);
    for (let f = a; f <= b; f++) {
      const next = evScore(e, f + 1);
      if (cur > 0 && cur >= prev && cur > next) vals.push({ f, s: cur });
      prev = cur; cur = next;
    }
    vals.sort((p, q) => q.s - p.s);
    return vals.slice(0, K);
  });

  const dp = (cands) => {
    // normalise scores: a typical clear onset ≈ 1
    const tops = cands.map((c) => (c[0] ? c[0].s : 0)).filter((v) => v > 0).sort((a, b) => a - b);
    const ref = tops.length ? tops[Math.floor(tops.length * 0.6)] : 1;
    const n = events.length;
    const cost = cands.map((c) => new Float64Array(c.length).fill(Infinity));
    const from = cands.map((c) => new Int32Array(c.length * 2).fill(-1));
    const SKIP = 0.7, LAMBDA = 6;
    const norm = (s) => Math.min(1.2, s / ref);
    let bestStart = Infinity;
    // the best path so far, whatever event it ended on (+ SKIP for each event since): when nothing fits on
    // (a long gap, a misheard passage) the path goes on from there instead of starting all over
    let rb = Infinity, rbJ = -1, rbC = -1;
    const RESTART = 3;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        rb += SKIP;
        for (let d = 0; d < cands[i - 1].length; d++) if (cost[i - 1][d] < rb) { rb = cost[i - 1][d]; rbJ = i - 1; rbC = d; }
      }
      for (let c = 0; c < cands[i].length; c++) {
        const tau = cands[i][c].f / FPS;
        let best = i * SKIP - norm(cands[i][c].s); // start here, skipping everything before
        let bj = -1, bc = -1;
        if (rbJ >= 0) {
          // going on after a gap still keeps the tempo (more loosely): no jumping a bar ahead or back
          const dt = events[i].t - events[rbJ].t;
          const dtau = tau - cands[rbJ][rbC].f / FPS;
          if (dtau > 0.005) {
            // how far the drift moved across the gap, against what a gradual change could explain
            const dd = (dtau - dt * scale) / (0.15 + 0.1 * dt);
            const v = rb + RESTART + 0.5 * dd * dd - norm(cands[i][c].s);
            if (v < best) { best = v; bj = rbJ; bc = rbC; }
          }
        }
        for (let j = Math.max(0, i - 4); j < i; j++) {
          const dt = events[i].t - events[j].t;
          for (let d = 0; d < cands[j].length; d++) {
            const pc = cost[j][d];
            if (pc === Infinity) continue;
            const dtau = tau - cands[j][d].f / FPS;
            if (dtau <= (dt < 0.04 ? -0.001 : 0.005) || dtau < dt * 0.3 - 0.02) continue;
            const lr = Math.log((dtau + 0.06) / (dt + 0.06));
            const v = pc + (i - j - 1) * SKIP + LAMBDA * lr * lr - norm(cands[i][c].s);
            if (v < best) { best = v; bj = j; bc = d; }
          }
        }
        cost[i][c] = best;
        from[i][c * 2] = bj; from[i][c * 2 + 1] = bc;
      }
      if (i === 0) bestStart = 0;
    }
    // end: best over the last events (skipping the rest)
    let ei = -1, ec = -1, ev = Infinity;
    for (let i = Math.max(0, n - 5); i < n; i++) {
      for (let c = 0; c < cands[i].length; c++) {
        const v = cost[i][c] + (n - 1 - i) * SKIP;
        if (v < ev) { ev = v; ei = i; ec = c; }
      }
    }
    const tau = new Array(n).fill(null);
    const strength = new Array(n).fill(0);
    while (ei >= 0 && ec >= 0) {
      tau[ei] = cands[ei][ec].f / FPS;
      strength[ei] = norm(cands[ei][ec].s);
      const j = from[ei][ec * 2], d = from[ei][ec * 2 + 1];
      ei = j; ec = d;
    }
    void bestStart;
    return { tau, strength };
  };

  // pass 1: wide windows around where the app expects each note
  if (onProgress) onProgress(0.75);
  await sleep0();
  // where does the music start, and how much faster / slower is it overall? The shift (−15…+30 s) and scale
  // (×0.8…×1.25) at which the first minute of notes lines up best with the onsets. Using many notes keeps a
  // repeated opening from lining up with its own repeat; the scale keeps a recording in another tempo in reach.
  let shift = 0, scale = 1;
  {
    const first = events.filter((e) => e.t <= events[0].t + 60).slice(0, 220);
    const f0 = frameOf(events[0].t);
    const fit = (sc, sh) => {
      let sum = 0;
      for (const e of first) {
        const f = Math.round((e.t - events[0].t) * sc * FPS) + f0 + sh;
        if (f < 3 || f >= frames - 2) continue;
        sum += Math.max(evScore(e, f - 1), evScore(e, f), evScore(e, f + 1));
      }
      return sum;
    };
    // coarse: every scale step, every other frame
    const coarse = [];
    for (let sc = 0.8; sc <= 1.2501; sc += 0.025) {
      for (let sh = Math.round(-15 * FPS); sh <= Math.round(30 * FPS); sh += 2) coarse.push([fit(sc, sh), sc, sh]);
      await sleep0();
    }
    coarse.sort((p, q) => q[0] - p[0]);
    // fine: the best few distinct places, scale ±0.0125 in steps of 0.0025 and shift ±10 frames — a recording whose
    // tempo falls between the coarse steps would otherwise line up better with a repeat of the opening
    const picks = [];
    for (const c of coarse) {
      if (picks.every((q) => Math.abs(q[2] - c[2]) > 25 || Math.abs(q[1] - c[1]) > 0.03)) picks.push(c);
      if (picks.length >= 10) break;
    }
    let best = -Infinity;
    const top = coarse.length ? coarse[0][0] : 1;
    for (const [, sc0, sh0] of picks) {
      for (let sc = sc0 - 0.0125; sc <= sc0 + 0.01251; sc += 0.0025) {
        for (let sh = sh0 - 10; sh <= sh0 + 10; sh++) {
          // equal fits: the smaller change (a recording usually starts near where the offset says)
          const v = fit(sc, sh) - top * (0.004 * Math.abs(sh / FPS) + 0.05 * Math.abs(sc - 1));
          if (v > best) { best = v; shift = sh; scale = sc; }
        }
      }
      await sleep0();
    }
  }
  const expect = (t) => Math.round((t - events[0].t) * scale * FPS) + frameOf(events[0].t) + shift;
  const c1 = candidates((i) => expect(events[i].t), (i) => (2.5 + Math.min(20, 0.06 * (events[i].t - events[0].t))) * FPS, 12);
  const p1 = dp(c1);
  // interpolate the path (engine time -> recording time) for the fine pass
  const known = [];
  for (let i = 0; i < events.length; i++) if (p1.tau[i] !== null) known.push([events[i].t, p1.tau[i]]);
  if (known.length < Math.max(6, events.length * 0.3)) return { ok: false, reason: "no-match" };
  const interp = (pts, t) => {
    if (t <= pts[0][0]) return pts[0][1] + (t - pts[0][0]);
    const L = pts.length - 1;
    if (t >= pts[L][0]) return pts[L][1] + (t - pts[L][0]);
    let lo = 0, hi = L;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) lo = m; else hi = m; }
    const [t0, v0] = pts[lo], [t1, v1] = pts[hi];
    return t1 > t0 ? v0 + ((t - t0) / (t1 - t0)) * (v1 - v0) : v0;
  };
  // pass 2: ±0.35 s around pass 1
  if (onProgress) onProgress(0.85);
  await sleep0();
  const c2 = candidates((i) => interp(known, events[i].t) * FPS, () => 0.35 * FPS, 6);
  const p2 = dp(c2);
  if (onProgress) onProgress(0.95);

  // recording time of every event (engine scale: rec + offset), gaps filled in
  const pts = [];
  let good = 0;
  for (let i = 0; i < events.length; i++) {
    if (p2.tau[i] === null) continue;
    pts.push([events[i].t, p2.tau[i] + offset, events[i].beat, p2.strength[i]]);
    if (p2.strength[i] > 0.35) good++;
  }
  if (pts.length < Math.max(6, events.length * 0.3)) return { ok: false, reason: "no-match" };
  const confidence = good / events.length;

  // drift = recording − app, smoothed (median of 5) so a single misheard onset does not show
  const raw = pts.map((p) => p[1] - p[0]);
  const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[s.length >> 1]; };
  const smooth = raw.map((_, i) => med(raw.slice(Math.max(0, i - 2), i + 3)));
  const d0 = med(smooth.slice(0, Math.min(8, smooth.length)));
  const curve = pts.map((p, i) => ({ t: p[0], beat: p[2], d: smooth[i] - d0 }));
  const recAt = (beat) => { // engine time of a beat in the recording (aligned at the first note)
    const arr = curve.map((c) => [c.beat, c.t + c.d]);
    return interp(arr, beat);
  };

  // per bar: how long it lasts in the app and in the recording
  const mBeats = engine.measures || [];
  const mNums = (engine.steps && engine.steps.measureNumbers) || [];
  const firstBeat = events[0].beat, lastBeat = events[events.length - 1].beat;
  const bars = [];
  for (let m = 0; m < mBeats.length; m++) {
    const b0 = mBeats[m];
    const b1 = m + 1 < mBeats.length ? mBeats[m + 1] : lastBeat;
    if (b1 <= firstBeat - 1e-6 || b0 > lastBeat + 1e-6 || b1 - b0 < 1e-6) continue;
    const s = Math.max(b0, firstBeat), e = Math.min(b1, lastBeat);
    if (e - s < 1e-6) continue;
    const appD = engine.beatToTime(e) - engine.beatToTime(s);
    const recD = recAt(e) - recAt(s);
    bars.push({ n: mNums[m] ?? m + 1, b0: s, b1: e, appD, recD, delta: recD - appD, drift: recAt(e) - engine.beatToTime(e) });
  }

  // findings: runs of bars where the recording keeps pulling away in the same direction
  const findings = [];
  const tw = engine.tempoWords;
  const fermataSteps = (engine.timedSteps || []).filter((s) => s.fermataBeats > 0);
  let i = 0;
  // a run = bars that all pull the same way (each by more than a hair); it is reported when it adds up
  const pulls = (b) => Math.abs(b.delta) > Math.max(0.015, 0.008 * b.appD);
  while (i < bars.length) {
    if (!pulls(bars[i])) { i++; continue; }
    const sign = Math.sign(bars[i].delta);
    let j = i;
    while (j + 1 < bars.length && pulls(bars[j + 1]) && Math.sign(bars[j + 1].delta) === sign) j++;
    const seg = bars.slice(i, j + 1);
    const total = seg.reduce((a, b) => a + b.delta, 0);
    if (Math.abs(total) < Math.max(0.1, 0.03 * seg.reduce((a, b) => a + b.appD, 0))) { i = j + 1; continue; }
    const b0 = seg[0].b0, b1 = seg[seg.length - 1].b1;
    const appD = seg.reduce((a, b) => a + b.appD, 0);
    const recD = seg.reduce((a, b) => a + b.recD, 0);
    const beats = b1 - b0;
    const f = {
      bar: seg[0].n, barEnd: seg[seg.length - 1].n, delta: recD - appD, appD, recD,
      appBpm: (beats * 60) / appD, recBpm: (beats * 60) / recD,
      at: engine.beatToTime(b0), drift: seg[seg.length - 1].drift - d0, kind: "tempo"
    };
    const ferm = fermataSteps.filter((s) => s.beat >= b0 - 1e-6 && s.beat < b1 - 1e-6);
    const ramp = tw && tw.ramps ? tw.ramps.find((r) => r.startBeat < b1 - 1e-6 && r.endBeat > b0 + 1e-6) : null;
    const mark = tw && tw.tempos ? tw.tempos.find((t) => Math.abs(t.beat - b0) < 1e-6 && t.beat > firstBeat + 1e-6) : null;
    if (ferm.length) {
      // the fermata's own hold: from its note to the next note, app vs recording
      let best = null;
      for (const s of ferm) {
        const end = s.beat + s.beats;
        const a = engine.beatToTime(end) - engine.beatToTime(s.beat);
        const r = recAt(end) - recAt(s.beat);
        if (!best || Math.abs(r - a) > Math.abs(best.r - best.a)) best = { s, a, r };
      }
      if (best && Math.abs(best.r - best.a) > 0.5 * Math.abs(f.delta)) {
        f.kind = "fermata";
        f.holdApp = best.a; f.holdRec = best.r;
        f.bar = barOf(bars, best.s.beat) ?? f.bar; f.barEnd = f.bar;
        f.at = engine.beatToTime(best.s.beat);
      }
    }
    if (f.kind === "tempo" && ramp) { f.kind = "ramp"; f.rampTo = ramp.to; }
    else if (f.kind === "tempo" && mark) { f.kind = "tempoMark"; }
    findings.push(f);
    i = j + 1;
  }

  // anchors for the fix: every clearly heard note, on the smoothed path, kept strictly increasing
  const anchors = [];
  for (let k = 0; k < pts.length; k++) {
    if (pts[k][3] < 0.35 && k !== 0 && k !== pts.length - 1) continue;
    const time = pts[k][0] + smooth[k] - d0;
    const last = anchors[anchors.length - 1];
    if (last && (pts[k][2] <= last.beat + 1e-6 || time <= last.time + 0.01)) continue;
    anchors.push({ beat: pts[k][2], time });
  }
  const t0 = anchors.length ? anchors[0].time : 0;
  for (const a of anchors) a.time -= t0;

  let maxDrift = 0, maxAt = 0;
  for (const c of curve) if (Math.abs(c.d) > Math.abs(maxDrift)) { maxDrift = c.d; maxAt = c.t; }
  // what the viewer actually sees: the drift plus a wrong music offset
  let worst = d0, worstAt = curve.length ? curve[0].t : 0;
  for (const c of curve) if (Math.abs(c.d + d0) > Math.abs(worst)) { worst = c.d + d0; worstAt = c.t; }
  if (onProgress) onProgress(1);
  return {
    ok: true,
    confidence, // share of the score's notes clearly heard in the recording
    offsetError: d0, // the track starts this much late (+) / early (−) for the current offset
    suggestedOffset: offset - d0 - (curve.length ? 0 : 0),
    curve, // [{ t, beat, d }]: drift (s, + = the recording is later) along the score
    maxDrift, maxAt,
    worst, worstAt, // the largest gap as heard, offset included
    findings, // [{ kind: fermata|ramp|tempoMark|tempo, bar, barEnd, delta, appD, recD, appBpm, recBpm, at, drift, … }]
    anchors, // for PlaybackEngine.setSync (time from the first note)
    firstOnset: pts.length ? pts[0][1] - offset : 0 // recording time of the first note
  };
}

function barOf(bars, beat) {
  for (const b of bars) if (beat >= b.b0 - 1e-6 && beat < b.b1 - 1e-6) return b.n;
  return null;
}
