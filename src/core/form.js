// form.js — repeats, voltas ("1." / "2." endings), D.C. / D.S., Fine, To Coda: the order the bars are PLAYED in.
// The strip stays as written (one line, every bar once). With "Play repeats" on, the timeline is unrolled into the
// played order: at a repeat the camera glides back to where the repeat starts (playbackEngine.getStateAtTime), a
// first ending is skipped on the way through the second time, and after a D.C. / D.S. the music goes on to Fine or
// jumps to the Coda — as MuseScore plays it (no repeats taken again after a jump; the last ending then).
//
//   parseForm(xml)          → { measures, segments } | null (null: the bars are played as written)
//   unrollTimeline(steps, form) → steps in played order: beat = played beat, wbeat = written beat
//   unrollTempoWords(tw, form)  → rit. / accel. / a tempo / fermatas at their played beats

const EPS = 1e-6;
const num = (el, sel) => Number(((el && el.querySelector(sel)) || {}).textContent) || 0;

/** "1, 2" / "1." / "1-3" → [1, 2] / [1] / [1, 2, 3] */
function endingNumbers(text) {
  const out = [];
  for (const part of String(text || "").split(/[,\s]+/)) {
    const r = /^(\d+)\s*[-–]\s*(\d+)/.exec(part);
    if (r) { for (let i = Number(r[1]); i <= Number(r[2]) && i < 50; i++) out.push(i); continue; }
    const n = parseInt(part, 10);
    if (Number.isFinite(n) && n > 0) out.push(n);
  }
  return out;
}

/**
 * The bars of the first part with their repeat signs, and the order they are played in.
 * @returns {{ measures: object[], segments: { w0, w1 }[] } | null}
 */
export function parseForm(xmlText) {
  if (!xmlText || !/<repeat\b|<ending\b|dacapo|dalsegno|tocoda|fine=|>\s*(D\.\s*[CS]\b|Da Capo|Dal Segno|Fine\b|To Coda)/i.test(xmlText)) return null;
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) return null;
  const part = doc.querySelector("part");
  if (!part) return null;
  const measures = [];
  let divisions = 1;
  let start = 0;
  let openEnding = null; // numbers of the ending still open (it may run over several bars)
  for (const measure of part.children) {
    if (measure.tagName !== "measure") continue;
    let cursor = 0, maxCursor = 0;
    for (const el of measure.children) {
      const tag = el.tagName;
      if (tag === "attributes") {
        const d = el.querySelector("divisions");
        if (d) divisions = Number(d.textContent) || divisions;
      } else if (tag === "note") {
        if (!el.querySelector(":scope > chord") && !el.querySelector(":scope > grace")) cursor += num(el, ":scope > duration");
      } else if (tag === "backup") cursor -= num(el, ":scope > duration");
      else if (tag === "forward") cursor += num(el, ":scope > duration");
      if (cursor > maxCursor) maxCursor = cursor;
    }
    const m = {
      index: measures.length, start, end: start + maxCursor / divisions, number: measure.getAttribute("number") || "",
      forward: false, backward: 0, endings: null, segno: false, coda: false, fine: false, dacapo: false, dalsegno: false, tocoda: false
    };
    let endingStop = false;
    for (const b of measure.querySelectorAll(":scope > barline")) {
      const rep = b.querySelector("repeat");
      if (rep && rep.getAttribute("direction") === "forward") m.forward = true;
      if (rep && rep.getAttribute("direction") === "backward") m.backward = Math.max(2, Number(rep.getAttribute("times")) || 2);
      const en = b.querySelector("ending");
      if (en) {
        const type = en.getAttribute("type");
        if (type === "start") openEnding = endingNumbers(en.getAttribute("number"));
        else if (type === "stop" || type === "discontinue") endingStop = true;
      }
    }
    if (openEnding && openEnding.length) m.endings = openEnding;
    if (endingStop) openEnding = null;
    for (const s of measure.querySelectorAll("sound")) {
      if (s.hasAttribute("segno")) m.segno = true;
      if (s.hasAttribute("coda")) m.coda = true;
      if (s.getAttribute("fine") !== null) m.fine = true;
      if (s.getAttribute("dacapo") === "yes") m.dacapo = true;
      if (s.hasAttribute("dalsegno")) m.dalsegno = true;
      if (s.hasAttribute("tocoda")) m.tocoda = true;
    }
    // a segno / coda sign without its sound attribute (some programs write only the sign)
    if (measure.querySelector("direction-type > segno")) m.segno = true;
    if (measure.querySelector("direction-type > coda") && !m.tocoda) m.coda = true;
    // MuseScore 4.7 writes the jumps as words only ("D.C. al Fine", "To Coda", "Fine") and the signs in its music
    // font (U+E047 segno, U+E048 coda)
    for (const w of measure.querySelectorAll("direction-type > words")) {
      const raw = w.textContent || "";
      const t = raw.toLowerCase().replace(/\s+/g, " ").trim();
      if (//.test(raw)) m.segno = true;
      if (/^(to|al) coda\b/.test(t)) m.tocoda = true;
      else if (//.test(raw) && !/coda/.test(t)) m.coda = true;
      if (/^fine\b/.test(t)) m.fine = true;
      if (/^(d\. ?c\.?|da capo)(\s|$)/.test(t)) m.dacapo = true;
      if (/^(d\. ?s\.?|dal segno)(\s|$)/.test(t)) m.dalsegno = true;
    }
    measures.push(m);
    start = m.end;
  }
  if (!measures.length) return null;
  // the ending blocks: the bars of consecutive endings, and the last pass any of them is for
  for (let i = 0; i < measures.length; i++) {
    if (!measures[i].endings) continue;
    let j = i;
    while (j + 1 < measures.length && measures[j + 1].endings) j++;
    const last = Math.max(...measures.slice(i, j + 1).flatMap((m) => m.endings));
    for (let k = i; k <= j; k++) measures[k].lastPass = last;
    i = j;
  }

  const order = playOrder(measures);
  if (!order) return null;
  // contiguous runs of bars → segments of written beats
  const segments = [];
  for (const idx of order) {
    const m = measures[idx];
    const last = segments[segments.length - 1];
    if (last && last.next === idx) { last.w1 = m.end; last.next = idx + 1; }
    else segments.push({ w0: m.start, w1: m.end, next: idx + 1 });
  }
  if (segments.length < 2) return null; // played straight through
  return { measures, segments: segments.map(({ w0, w1 }) => ({ w0, w1 })) };
}

/** Bar indices in played order, or null when that is simply every bar once. */
function playOrder(measures) {
  const n = measures.length;
  const order = [];
  let i = 0;
  let repeatStart = 0;
  let pass = 1; // the time through the current repeat
  let jumped = false; // after a D.C. / D.S.: repeats are not taken again, the last ending is played
  let toCoda = false; // after a D.C. / D.S. "al Coda": jump at "To Coda"
  const taken = new Map(); // backward repeat bar → times it sent us back
  let returning = false;
  const segnoAt = measures.findIndex((m) => m.segno);
  const codaAt = measures.findIndex((m, k) => m.coda && k > 0);
  for (let guard = 0; i < n && guard < n * 12; guard++) {
    const m = measures[i];
    if (m.forward) {
      if (!returning) { repeatStart = i; pass = 1; }
      returning = false;
    }
    if (m.endings) {
      const want = jumped ? m.lastPass : pass;
      if (!m.endings.includes(want)) { i++; continue; }
    }
    order.push(i);
    if (jumped && m.fine) break;
    if (jumped && toCoda && m.tocoda && codaAt > i) { i = codaAt; toCoda = false; continue; }
    if (m.backward && !jumped) {
      const t = taken.get(i) || 0;
      if (t < m.backward - 1) {
        taken.set(i, t + 1);
        pass++;
        returning = true;
        i = repeatStart;
        continue;
      }
      taken.set(i, 0);
      pass = 1;
      repeatStart = i + 1; // a later end repeat without a start repeat goes back to here
    }
    if (!jumped && (m.dacapo || (m.dalsegno && segnoAt >= 0))) {
      jumped = true;
      toCoda = measures.some((x) => x.tocoda) && codaAt >= 0;
      i = m.dacapo ? 0 : segnoAt;
      repeatStart = i;
      continue;
    }
    i++;
  }
  const straight = order.length === n && order.every((v, k) => v === k);
  return straight ? null : order;
}

/** Played beat → written beat, through the segments (for the beats of one played segment). */
function segmentOffsets(form) {
  let p = 0;
  return form.segments.map((s) => {
    const o = { ...s, p0: p };
    p += s.w1 - s.w0;
    return o;
  });
}

/**
 * The timeline in played order. Steps, glow items, keys and bars inside each played segment are copied to their
 * played beats; a step that ends a segment where the music jumps gets `jump` (the camera glides).
 */
export function unrollTimeline(steps, form) {
  if (!form || !steps || !steps.length) return steps;
  const segs = segmentOffsets(form);
  const out = [];
  segs.forEach((s, si) => {
    for (const st of steps) {
      const wb = st.wbeat ?? st.beat;
      if (wb < s.w0 - EPS || wb >= s.w1 - EPS) continue;
      out.push({ ...st, beat: wb - s.w0 + s.p0, wbeat: wb, seg: si });
    }
  });
  if (!out.length) return steps;
  // durations up to the next played onset (the last step keeps its own); every segment boundary is a jump
  // (back to a repeat, over an ending, D.C. / D.S. / Coda): the camera glides there
  for (let i = 0; i < out.length; i++) {
    const cur = out[i];
    const next = out[i + 1];
    if (next) cur.beats = Math.max(next.beat - cur.beat, 1e-4);
    if (next && next.seg !== cur.seg) cur.jump = true;
    cur.fermataBeats = Math.min(cur.beats, cur.fermataBeats || 0);
  }
  const clip = (list, a, b) => {
    const res = [];
    segs.forEach((s) => {
      for (const it of list) {
        const s0 = it[a], s1 = it[b];
        if (s1 <= s.w0 + EPS || s0 >= s.w1 - EPS) continue;
        res.push({ ...it, [a]: Math.max(s0, s.w0) - s.w0 + s.p0, [b]: Math.min(s1, s.w1) - s.w0 + s.p0 });
      }
    });
    return res;
  };
  out.items = clip(steps.items || [], "startBeat", "endBeat").sort((x, y) => x.startBeat - y.startBeat);
  out.keys = clip(steps.keys || [], "beat", "endBeat").sort((x, y) => x.beat - y.beat);
  out.measures = [];
  out.measureNumbers = [];
  for (const s of segs) {
    (steps.measures || []).forEach((b, k) => {
      if (b < s.w0 - EPS || b >= s.w1 - EPS) return;
      out.measures.push(b - s.w0 + s.p0);
      out.measureNumbers.push((steps.measureNumbers || [])[k]);
    });
  }
  out.hasSecondStaff = steps.hasSecondStaff;
  out.written = steps; // the timeline as written
  out.form = form;
  return out;
}

/** rit. / accel. / a tempo / fermata shapes at their played beats (a ramp ends with its segment at the latest). */
export function unrollTempoWords(tw, form) {
  if (!tw || !form) return tw;
  const segs = segmentOffsets(form);
  const at = (b, s) => b - s.w0 + s.p0;
  const inSeg = (b, s) => b >= s.w0 - EPS && b < s.w1 - EPS;
  const ramps = [], resets = [], fermatas = [];
  for (const s of segs) {
    for (const r of tw.ramps || []) if (inSeg(r.startBeat, s)) ramps.push({ ...r, startBeat: at(r.startBeat, s), endBeat: at(Math.min(r.endBeat, s.w1), s) });
    for (const b of tw.resets || []) if (inSeg(b, s)) resets.push(at(b, s));
    for (const f of tw.fermatas || []) if (inSeg(f.beat, s)) fermatas.push({ ...f, beat: at(f.beat, s) });
  }
  ramps.sort((a, b) => a.startBeat - b.startBeat);
  resets.sort((a, b) => a - b);
  fermatas.sort((a, b) => a.beat - b.beat);
  return { ...tw, ramps, resets, fermatas };
}
