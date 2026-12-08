// tempoWords.js — gradual tempo changes written as words in a MusicXML score: rit., rall., accel., a tempo …
// OSMD lays these words out but the timeline ignored them, so a ritardando never slowed the video down (and a
// recording played with it drifted ahead of the notes at the end). They are read here straight from the XML.
//
// Result, in quarter beats from the start (the same unit as the timeline's step.beat):
//   ramps:  [{ startBeat, endBeat, to }]  the tempo goes linearly from ×1 (or the current factor) to ×`to`
//   resets: [beat]                         "a tempo" / "tempo primo": back to ×1
// Like MuseScore 4: the change runs along its dashed line ("rall. - - - -"); without a line, to the end of its
// measure (at least two beats). After a ramp the new tempo holds until "a tempo" or the next written tempo.

// Fermata shapes (MusicXML) → hold, relative to a normal fermata: MuseScore 4 holds very short ×1.25, short ×1.5,
// normal ×2, long ×3, very long ×4 — i.e. (stretch − 1) × weight with the normal stretch on page 3.
const FERMATA_WEIGHT = { normal: 1, angled: 0.5, "double-angled": 0.25, square: 2, "double-square": 3, "double-dot": 1, "half-curve": 1, curlew: 1 };

// MuseScore 4 defaults for gradual tempo changes (end tempo as a factor of the tempo before it)
const WORDS = [
  [/^(poco\s+)?(rit|ritard|ritardando|ritenuto|riten)\b/, 0.75],
  [/^(poco\s+)?(rall|rallent|rallentando)\b/, 0.75],
  [/^(molto\s+)(rit|ritard|ritardando|rall|rallentando)\b/, 0.6],
  [/^allarg(ando)?\b/, 0.75],
  [/^(s?lentando)\b/, 0.75],
  [/^(calando|morendo|smorzando)\b/, 0.5],
  [/^(poco\s+)?(accel|accelerando)\b/, 1.33],
  [/^(molto\s+)(accel|accelerando)\b/, 1.5],
  [/^stringendo\b|^string\b/, 1.5],
  [/^precipitando\b/, 1.15]
];
const RESET = /^(a\s+tempo|tempo\s+(i|1|primo)|tempo\s+giusto|in\s+tempo)\b/;

function rampFactor(text) {
  const t = text.toLowerCase().replace(/[.…]+/g, " ").replace(/\s+/g, " ").trim();
  if (RESET.test(t)) return "reset";
  for (const [re, f] of WORDS) if (re.test(t)) return f;
  return null;
}

/** Reads a .mxl (zip) or plain MusicXML file and returns the score XML text. */
export async function readMusicXmlText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!(buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b)) {
    let text;
    if (buf[0] === 0xff && buf[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buf);
    else if (buf[0] === 0xfe && buf[1] === 0xff) text = new TextDecoder("utf-16be").decode(buf);
    else text = new TextDecoder("utf-8").decode(buf);
    return text.replace(/^﻿/, "");
  }
  const entries = unzipIndex(buf);
  let root = null;
  const container = entries.get("META-INF/container.xml");
  if (container) {
    const m = /full-path="([^"]+)"/.exec(new TextDecoder().decode(await inflate(buf, container)));
    if (m) root = m[1];
  }
  if (!root || !entries.has(root)) root = [...entries.keys()].find((n) => !n.startsWith("META-INF/") && /\.(xml|musicxml)$/i.test(n));
  if (!root) return null;
  return new TextDecoder("utf-8").decode(await inflate(buf, entries.get(root))).replace(/^﻿/, "");
}

// --- minimal zip reader (central directory; stored or deflated entries) ---
function unzipIndex(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  const map = new Map();
  if (eocd < 0) return map;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  for (let k = 0; k < count && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    map.set(name, { method, csize, local });
    p += 46 + nlen + elen + clen;
  }
  return map;
}

async function inflate(b, e) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
  const data = b.subarray(start, start + e.csize);
  if (e.method === 0) return data;
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// --- the words and their positions ---
/** Gradual tempo changes of a MusicXML score (see the top of this file). */
export function parseTempoWords(xmlText) {
  const out = { ramps: [], resets: [], tempos: [], lines: [], marks: [], fermatas: [] };
  if (!xmlText) return out;
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const part = doc.querySelector("part");
  if (!part) return out;

  let divisions = 1;
  let measureStart = 0; // in quarters
  const found = []; // { beat, factor, measureEnd, dashes: number|null }
  const dashStops = []; // { beat, number }
  const tempoMarks = []; // { beat, bpm, metronome } from <sound tempo="…">
  const wordLines = []; // words followed by a dashed line ("rall. - - - -", "cresc. - - -"): { text, beat, dashes }
  // lines of <bracket> (MuseScore 4.7: a rit. with its solid line, text lines, plain lines): their own numbers
  const bracketLines = []; // { text|null, beat, number, type, startHook, staff, below }
  const bracketStops = []; // { beat, number, endHook, endLength }
  let lastWords = null;
  const readSound = (el, beat) => {
    const s = el.tagName === "sound" ? el : el.querySelector(":scope > sound");
    const bpm = s ? Number(s.getAttribute("tempo")) : 0;
    if (bpm > 0) tempoMarks.push({ beat, bpm, metronome: !!(el.querySelector && el.querySelector("direction-type > metronome")) });
  };
  for (const measure of part.children) {
    if (measure.tagName !== "measure") continue;
    let cursor = 0, maxCursor = 0; // in divisions, inside the measure
    let noteStart = 0; // where the last non-chord note started (a chord note shares it)
    const pending = [];
    for (const el of measure.children) {
      const tag = el.tagName;
      if (tag === "attributes") {
        const d = el.querySelector("divisions");
        if (d) divisions = Number(d.textContent) || divisions;
      } else if (tag === "note") {
        const dur = Number((el.querySelector(":scope > duration") || {}).textContent) || 0;
        const isChord = !!el.querySelector(":scope > chord");
        const isGrace = !!el.querySelector(":scope > grace");
        if (!isChord && !isGrace) noteStart = cursor;
        // fermata shape → how long it holds, relative to a normal one (MuseScore 4: ×2 normal, ×1.5 short …)
        const ferm = el.querySelector(":scope > notations > fermata");
        if (ferm && !isGrace) {
          const shape = (ferm.textContent || "").trim() || "normal";
          out.fermatas.push({ beat: measureStart + (isChord ? noteStart : cursor) / divisions, weight: FERMATA_WEIGHT[shape] ?? 1 });
        }
        if (!isChord && !isGrace) cursor += dur;
      } else if (tag === "backup") {
        cursor -= Number((el.querySelector("duration") || {}).textContent) || 0;
      } else if (tag === "forward") {
        cursor += Number((el.querySelector("duration") || {}).textContent) || 0;
      } else if (tag === "direction") {
        const off = Number((el.querySelector(":scope > offset") || {}).textContent) || 0;
        const beat = measureStart + (cursor + off) / divisions;
        const words = [...el.querySelectorAll("direction-type > words")].map((w) => w.textContent).join(" ").trim();
        const dash = el.querySelector("direction-type > dashes");
        if (words) {
          const f = rampFactor(words);
          const num = dash && dash.getAttribute("type") === "start" ? dash.getAttribute("number") || "1" : null;
          if (f !== null) pending.push({ beat, factor: f, dashes: num });
          lastWords = { text: words, beat, dashes: num };
          if (num !== null) wordLines.push(lastWords);
        } else if (dash && dash.getAttribute("type") === "start") {
          // the line of the word just before it ("rall." then a separate dashes-start)
          const num = dash.getAttribute("number") || "1";
          const last = pending[pending.length - 1] || found[found.length - 1];
          if (last && last.factor !== "reset" && last.dashes === null) last.dashes = num;
          if (lastWords && lastWords.dashes === null) { lastWords.dashes = num; wordLines.push(lastWords); }
        }
        if (dash && dash.getAttribute("type") === "stop") dashStops.push({ beat, number: dash.getAttribute("number") || "1" });
        // a bracket line: drawn like the dashed ones (drawWordLines), solid / dashed / dotted, with its hooks; it does
        // not change the tempo (the tempo changes of a score are timed as before: words with dashes)
        for (const br of el.querySelectorAll("direction-type > bracket")) {
          const number = br.getAttribute("number") || "1";
          if (br.getAttribute("type") === "start") {
            const sameSpot = !words && lastWords && Math.abs(lastWords.beat - beat) < 1e-6 && !lastWords.bracket;
            const text = words || (sameSpot ? lastWords.text : null);
            if (sameSpot) lastWords.bracket = number;
            bracketLines.push({
              text, beat, number, type: br.getAttribute("line-type") || "solid", startHook: br.getAttribute("line-end") || "none",
              staff: Math.max(0, (Number((el.querySelector(":scope > staff") || {}).textContent) || 1) - 1),
              below: el.getAttribute("placement") === "below"
            });
          } else if (br.getAttribute("type") === "stop") {
            bracketStops.push({ beat, number, endHook: br.getAttribute("line-end") || "none", endLength: Number(br.getAttribute("end-length")) || 15 });
          }
        }
        // A tempo mark of words and a metronome mark, written on one line in MuseScore: "Più mosso (" ♩ = 176 ")".
        // MuseScore 4.7 also writes it as words with the note as a character of its music font (Leland Text,
        // U+ECA5 …), an empty metronome mark and the rest as words: "Più mosso (" + "" + "= 176)".
        // OSMD makes one label of the words of each direction-type.
        const parts = [];
        for (const dt of el.querySelectorAll(":scope > direction-type")) {
          const ws = [...dt.children].filter((c) => c.tagName === "words");
          if (ws.length) {
            const text = ws.map((w) => w.textContent).join("");
            if (stripMusicChars(text).trim()) parts.push({ kind: "words", text });
            const notes = [...text].map((ch) => SMUFL_NOTES[ch.codePointAt(0)]).filter(Boolean);
            if (notes.length) parts.push({ kind: "note", note: notes.find((n) => n !== "dot") || "quarter", dot: notes.includes("dot") });
          }
          for (const c of dt.children) {
            if (c.tagName !== "metronome" || c.getAttribute("print-object") === "no") continue;
            const pm = c.querySelector("per-minute");
            if (pm && pm.textContent.trim()) parts.push({ kind: "metronome", perMinute: pm.textContent.trim(), parens: c.getAttribute("parentheses") === "yes" });
          }
        }
        // (a metric modulation "♩ = ♩." has no words of its own: drawn by symbols.drawMusicText)
        if (parts.some((p) => p.kind === "words" && /[\p{L}\p{N}]/u.test(stripMusicChars(p.text))) && parts.some((p) => p.kind === "metronome" || p.kind === "note")) {
          out.marks.push({ beat, parts, below: el.getAttribute("placement") === "below" });
        }
        readSound(el, beat);
      } else if (tag === "sound") {
        readSound(el, measureStart + cursor / divisions);
      }
      if (cursor > maxCursor) maxCursor = cursor;
    }
    const measureEnd = measureStart + maxCursor / divisions;
    for (const f of pending) found.push({ ...f, measureEnd });
    measureStart = measureEnd;
  }

  for (const f of found) {
    if (f.factor === "reset") { out.resets.push(f.beat); continue; }
    let end = null;
    if (f.dashes !== null) {
      const stop = dashStops.find((s) => s.number === f.dashes && s.beat > f.beat);
      if (stop) end = stop.beat;
    }
    if (end === null) end = Math.max(f.measureEnd, f.beat + 2);
    if (end > f.beat) out.ramps.push({ startBeat: f.beat, endBeat: end, to: f.factor, line: f.dashes !== null });
  }
  out.ramps.sort((a, b) => a.startBeat - b.startBeat);
  // the dashed lines themselves (OSMD draws the word but not its line — drawWordLines draws it)
  for (const w of wordLines) {
    const stop = dashStops.find((st) => st.number === w.dashes && st.beat > w.beat);
    if (stop) out.lines.push({ text: w.text, startBeat: w.beat, endBeat: stop.beat, type: "dashed", factor: rampFactor(w.text) });
  }
  for (const b of bracketLines) {
    const stop = bracketStops.find((st) => st.number === b.number && st.beat > b.beat - 1e-6);
    if (!stop) continue;
    bracketStops.splice(bracketStops.indexOf(stop), 1);
    out.lines.push({
      text: b.text, startBeat: b.beat, endBeat: stop.beat, type: b.type, startHook: b.startHook, endHook: stop.endHook,
      endLength: stop.endLength, staff: b.staff, below: b.below, factor: b.text ? rampFactor(b.text) : null
    });
  }
  out.resets.sort((a, b) => a - b);

  // Written tempos. Several at the same spot (e.g. "Andantino" with a hidden 94 and "♩ = 90"): the visible
  // metronome mark wins, otherwise the last one — as MuseScore plays it. (OSMD took the first one, so such a
  // score ran 94 instead of 90 and a recording drifted away from the notes.)
  const byBeat = new Map();
  for (const t of tempoMarks) {
    const k = Math.round(t.beat * 1000) / 1000;
    const prev = byBeat.get(k);
    if (!prev || t.metronome || !prev.metronome) byBeat.set(k, t);
  }
  out.tempos = [...byBeat.entries()].map(([beat, t]) => ({ beat, bpm: t.bpm })).sort((a, b) => a.beat - b.beat);
  // A score that spells the change out with written tempos ("poco rit." over ♩=128, 123.6, … one every few
  // beats, often hidden) is played by those tempos alone: the word on top would slow it down a second time,
  // and a recording of the score drifted away from the notes after each such word. A word without a line also
  // gives way to a tempo written at its own spot ("accel." on a hidden ♩=64 that holds until "Tempo I").
  // MuseScore plays a rit. / accel. only as a gradual tempo change (exported with its dashed line); the same word
  // written as plain text is not played, so a recording of the score keeps its tempo there (Mariage d'Amour: nine
  // plain "rit." slowed the video down and the music ran ahead). Other programs' plain words still count.
  const software = ((doc.querySelector("identification encoding software") || {}).textContent || "").toLowerCase();
  const fromMuseScore = software.includes("musescore");
  out.ramps = out.ramps.filter((r) => {
    if (fromMuseScore && !r.line) return false;
    const from = r.line ? r.startBeat + 1e-6 : r.startBeat - 1e-6;
    return !out.tempos.some((t) => t.beat > from && t.beat < r.endBeat - 1e-6);
  });
  // MuseScore's recordings (measured on the C minor Prelude from WTC I, "rall." over its last two bars): a fermata
  // under the dashed line is not held at all, and once the line ends the tempo is back where it was (the final
  // chord's long fermata lasted ×3 at the old tempo). Played the same way here, the last chord comes on time.
  if (fromMuseScore) {
    for (const r of out.ramps) r.restore = true;
    out.fermatas = out.fermatas.map((f) =>
      out.ramps.some((r) => f.beat >= r.startBeat - 1e-6 && f.beat < r.endBeat - 1e-6) ? { ...f, weight: 0 } : f);
  }
  return out;
}

// --- slurs between voices or staves ---
// Which side of the notes a slur goes: its placement, else the sign of MuseScore's bezier-y at its start
// (up is positive in MusicXML): a slur from the left hand up into the right hand may still bend below the notes.
function slurSide(sl) {
  const p = sl.getAttribute("placement");
  if (p === "above" || p === "below") return p;
  const y = parseFloat(sl.getAttribute("bezier-y"));
  if (Number.isFinite(y) && y !== 0) return y > 0 ? "above" : "below";
  return null;
}

/**
 * MusicXML pairs a slur's start and stop by number, but MuseScore reuses number 1 for slurs that are open at the
 * same time in two voices (a left-hand slur and a right-hand slur), and a slur may run from one hand's voice or
 * staff to the other. OSMD then pairs the wrong ends and draws such slurs across the whole score. The slurs are
 * paired here (same number; the same voice first, else the one opened last); those between two voices or staves
 * — and stops without a start — are taken out of the XML that OSMD lays out, and returned to be drawn by the
 * timeline (timelineBuilder: crossSlurs). Returns the XML unchanged when there is nothing to take out.
 * @returns {{ xml: string, crossSlurs: { start: {beat, staff, voice}, stop: {beat, staff, voice}, placement }[] }}
 */
export function prepareSlurs(xmlText) {
  const none = { xml: xmlText, crossSlurs: [] };
  if (!xmlText || !/<slur\b/.test(xmlText)) return none;
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) return none;
  const crossSlurs = [];
  let changed = false;
  for (const part of doc.querySelectorAll("part")) {
    let divisions = 1;
    let measureStart = 0;
    const open = []; // { el, number, voice, staff, beat, measure }
    let measureIndex = -1;
    for (const measure of part.children) {
      if (measure.tagName !== "measure") continue;
      measureIndex++;
      let cursor = 0, maxCursor = 0, noteStart = 0;
      for (const el of measure.children) {
        const tag = el.tagName;
        const dur = Number((el.querySelector(":scope > duration") || {}).textContent) || 0;
        if (tag === "attributes") {
          const d = el.querySelector("divisions");
          if (d) divisions = Number(d.textContent) || divisions;
        } else if (tag === "backup") cursor -= dur;
        else if (tag === "forward") cursor += dur;
        else if (tag === "note") {
          const isChord = !!el.querySelector(":scope > chord");
          const isGrace = !!el.querySelector(":scope > grace");
          if (!isChord && !isGrace) noteStart = cursor;
          const at = {
            beat: Math.round((measureStart + noteStart / divisions) * 1e4) / 1e4,
            staff: Math.max(0, (Number((el.querySelector(":scope > staff") || {}).textContent) || 1) - 1),
            voice: Number((el.querySelector(":scope > voice") || {}).textContent) || 1
          };
          for (const sl of el.querySelectorAll(":scope > notations > slur")) {
            const type = sl.getAttribute("type");
            const number = sl.getAttribute("number") || "1";
            if (type === "start") { open.push({ el: sl, number, placement: slurSide(sl), grace: isGrace, measure: measureIndex, ...at }); continue; }
            if (type !== "stop") continue;
            const same = open.filter((o) => o.number === number);
            // the same voice first; another voice's start only from close by (MuseScore leaves out an end of some
            // slurs between the hands, and a start left open would otherwise catch a stop bars later)
            const start = same.filter((o) => o.voice === at.voice).pop() ||
              same.filter((o) => measureIndex - o.measure <= 2).pop();
            if (!start) { sl.remove(); changed = true; continue; } // a stop without a start: OSMD would draw it to the end
            open.splice(open.indexOf(start), 1);
            if (start.voice !== at.voice || start.staff !== at.staff) {
              if (!start.grace && !isGrace) crossSlurs.push({ start: { beat: start.beat, staff: start.staff, voice: start.voice }, stop: at, placement: start.placement });
              start.el.remove();
              sl.remove();
              changed = true;
            }
          }
          if (!isChord && !isGrace) cursor += dur;
        }
        if (cursor > maxCursor) maxCursor = cursor;
      }
      measureStart += maxCursor / divisions;
    }
    for (const o of open) { o.el.remove(); changed = true; } // starts that never stop
  }
  if (!changed) return none;
  return { xml: new XMLSerializer().serializeToString(doc), crossSlurs };
}

// --- tempo marks of words and a metronome mark, on one line ---
// SMuFL metronome notes (the music font of MuseScore's text: Leland Text): U+ECA2 … U+ECB7
const SMUFL_NOTES = { 0xeca2: "whole", 0xeca3: "half", 0xeca4: "half", 0xeca5: "quarter", 0xeca6: "quarter", 0xeca7: "eighth", 0xeca8: "eighth", 0xeca9: "sixteenth", 0xecaa: "sixteenth", 0xecb7: "dot" };
const stripMusicChars = (t) => String(t || "").replace(/[\uE000-\uF8FF]/g, "");
const normLabel = (t) => norm(stripMusicChars(t));

/** A metronome note drawn like the one in MuseScore's text (head on the baseline, stem up), em = font size. */
function drawNote(doc, note, dot, em) {
  const g = doc.createElementNS(SVG_NS, "g");
  g.setAttribute("class", "echo-tempo-note");
  const add = (tag, attrs) => { const e = doc.createElementNS(SVG_NS, tag); for (const k in attrs) e.setAttribute(k, String(attrs[k])); g.appendChild(e); return e; };
  const hx = em * 0.3, hy = -em * 0.16, rx = em * 0.3, ry = em * 0.2;
  const hollow = note === "half" || note === "whole";
  add("ellipse", hollow
    ? { cx: hx, cy: hy, rx: rx * 0.9, ry: ry * 0.85, transform: `rotate(-20 ${hx} ${hy})`, fill: "none", stroke: "#000000", "stroke-width": em * 0.08 }
    : { cx: hx, cy: hy, rx, ry, transform: `rotate(-20 ${hx} ${hy})`, fill: "#000000" });
  const sx = hx + rx * 0.88;
  if (note !== "whole") add("rect", { x: sx - em * 0.07, y: hy - em * 0.85, width: em * 0.07, height: em * 0.85, fill: "#000000" });
  const flags = note === "eighth" ? 1 : note === "sixteenth" ? 2 : 0;
  for (let i = 0; i < flags; i++) {
    const y0 = hy - em * 0.85 + i * em * 0.22;
    add("path", { d: `M${sx} ${y0} c ${em * 0.05} ${em * 0.25} ${em * 0.38} ${em * 0.3} ${em * 0.3} ${em * 0.62} c ${em * 0.04} ${-em * 0.28} ${-em * 0.2} ${-em * 0.38} ${-em * 0.3} ${-em * 0.42} z`, fill: "#000000" });
  }
  if (dot) add("circle", { cx: hx + rx + em * 0.22 + (flags ? em * 0.2 : 0), cy: hy, r: em * 0.065, fill: "#000000" });
  return g;
}

/**
 * OSMD draws the pieces of such a tempo mark apart and stacks them ("Più mosso (" under "= 176)"), and a note
 * written as a music-font character stays empty (the score's text font has none). The pieces are put on one line
 * here, at the height of the highest one (the lowest one for a mark below the staff), with the note drawn in.
 * @param marks parseTempoWords(...).marks
 */
let markSeq = 0;
export function joinTempoMarks(containerEl, marks) {
  const svg = containerEl && containerEl.querySelector("svg");
  if (!svg || !marks || !marks.length) return;
  const doc = svg.ownerDocument;
  const words = [...svg.querySelectorAll("g.osmd-tempo > text, g.osmd-words > text, g.vf-text > text")];
  const metros = [...svg.querySelectorAll("g.vf-bpm")];
  const used = new Set();
  // VexFlow draws the note of a metronome mark beside its text group, both inside g.vf-stavetempo: move them together
  const holder = (m) => (m.parentNode && /\bvf-stavetempo\b/.test(m.parentNode.getAttribute("class") || "") ? m.parentNode : m);
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const mark of marks) {
    // anchor: the drawn metronome mark of this value, or else the first words; the other pieces nearest to it
    const metroPart = mark.parts.find((p) => p.kind === "metronome");
    const firstWords = mark.parts.find((p) => p.kind === "words");
    const anchors = metroPart
      ? metros.filter((m) => !used.has(m) && m.querySelector("text") && m.querySelector("text").textContent.includes(metroPart.perMinute))
      : words.filter((w) => !used.has(w) && normLabel(w.textContent) === normLabel(firstWords.text));
    let best = null;
    for (const a of anchors) {
      const c0 = center(a);
      const pieces = [];
      let cost = 0;
      const taken = new Set();
      for (const p of mark.parts) {
        if (p.kind === "metronome") { pieces.push({ el: holder(a), text: a.querySelector("text"), kind: "metronome", key: a }); continue; }
        if (p.kind === "note") { pieces.push({ kind: "note", note: p.note, dot: p.dot }); continue; }
        if (!metroPart && p === firstWords) { taken.add(a); pieces.push({ el: a, text: a, kind: "words", key: a }); continue; }
        const want = normLabel(p.text);
        let w = null;
        let wd = Infinity;
        for (const el of words) {
          if (used.has(el) || taken.has(el) || normLabel(el.textContent) !== want) continue;
          const d = dist(center(el), c0);
          if (d < wd) { wd = d; w = el; }
        }
        if (!w) { cost = Infinity; break; }
        taken.add(w);
        cost += wd;
        pieces.push({ el: w, text: w, kind: "words", key: w });
      }
      if (cost < (best ? best.cost : Infinity) && cost < 400) best = { cost, pieces };
    }
    if (!best) continue;
    let pieces = best.pieces;
    pieces.forEach((p) => { if (p.key) used.add(p.key); });
    const first = pieces.find((p) => p.kind === "words").text;
    const fontSize = first.getAttribute("font-size") || "20px";
    const em = parseFloat(fontSize) || 20;
    // "Moderato (♩ = 80)": the brackets of a metronome mark (parentheses="yes"), which VexFlow leaves out
    const bracket = (ch) => {
      const t = doc.createElementNS(SVG_NS, "text");
      for (const a of ["font-family", "font-size", "font-weight", "font-style", "fill"]) if (first.hasAttribute(a)) t.setAttribute(a, first.getAttribute(a));
      t.setAttribute("x", first.getAttribute("x") || "0");
      t.setAttribute("y", first.getAttribute("y") || "0");
      t.textContent = ch;
      first.parentNode.appendChild(t);
      return { el: t, text: t, kind: "words" };
    };
    pieces = pieces.flatMap((p, i) => {
      const part = p.kind === "metronome" && mark.parts.find((q) => q.kind === "metronome");
      if (!part || !part.parens) return [p];
      const before = pieces[i - 1], after = pieces[i + 1];
      const open = before && before.kind === "words" && /\(\s*$/.test(before.text.textContent);
      const close = after && after.kind === "words" && /^\s*\)/.test(after.text.textContent);
      return [...(open ? [] : [bracket("(")]), p, ...(close ? [] : [bracket(")")])];
    });
    // the pieces of one mark glow as one (timelineBuilder)
    markSeq++;
    for (const p of pieces) if (p.el) p.el.setAttribute("data-echo-mark", String(markSeq));
    for (const p of pieces) {
      // the music-font character is drawn as a note instead (the text font has none)
      if (p.kind === "words" && stripMusicChars(p.text.textContent) !== p.text.textContent) p.text.textContent = stripMusicChars(p.text.textContent).replace(/\s+$/, "");
      if (p.kind !== "metronome") continue; // its text in the font of the words (the note keeps its size)
      p.text.setAttribute("font-size", fontSize);
      p.text.setAttribute("font-weight", first.getAttribute("font-weight") || "normal");
      p.text.setAttribute("font-style", first.getAttribute("font-style") || "normal");
    }
    const baselineOf = (p) => Number(p.text.getAttribute("y")) || 0;
    const ys = pieces.filter((p) => p.kind !== "note").map(baselineOf);
    const baseline = mark.below ? Math.max(...ys) : Math.min(...ys);
    let cursor = null; // right edge so far (user units)
    let prevText = "";
    for (const p of pieces) {
      const txt = p.kind === "words" ? p.text.textContent : "";
      // no space after "(" or before ")" / "," — a word space otherwise
      const gap = cursor === null ? 0 : /[(\s]$/.test(prevText) || /^[)\],.;:\s]/.test(txt) ? em * 0.08 : em * 0.3;
      if (p.kind === "note") {
        if (cursor === null) continue;
        const g = drawNote(doc, p.note, p.dot, em);
        g.setAttribute("transform", `translate(${(cursor + gap).toFixed(2)} ${baseline.toFixed(2)})`);
        first.parentNode.appendChild(g);
        let bb;
        try { bb = g.getBBox(); } catch (_) { bb = null; }
        cursor = cursor + gap + (bb ? bb.x + bb.width : em * 0.7);
        prevText = "♩";
        continue;
      }
      let bb;
      try { bb = p.el.getBBox(); } catch (_) { bb = null; }
      if (!bb) continue;
      const dx = cursor === null ? 0 : cursor + gap - bb.x; // the first piece stays where OSMD put it (horizontally)
      const dy = baseline - baselineOf(p);
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        const orig = p.el.getAttribute("transform") || "";
        p.el.setAttribute("transform", `translate(${dx.toFixed(2)} ${dy.toFixed(2)}) ${orig}`.trim());
      }
      cursor = bb.x + dx + bb.width;
      prevText = p.kind === "words" ? txt : "♩ = " + p.text.textContent;
    }
  }
}

// --- drawing the dashed lines into the score ---
const SVG_NS = "http://www.w3.org/2000/svg";
// what the dashed line must stay clear of (OSMD 2.3.1 / VexFlow class names; the beam copies are hidden twins)
const OBSTACLES = "g.vf-stavenote, path.vf-stem, path.vf-beam:not(.echo-beam-part), path.vf-flag, g.vf-stavetie, g.vf-modifiers, g.vf-ledgers";
const ORIG_TRANSFORM = "data-echo-orig-transform";
const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Draws the line after a word ("rall. - - - - -", "rit. ———", "Staff ———┐") into the rendered score, up to the
 * note where the line stops — as MuseScore shows it — and plain bracket lines. OSMD lays out the word only.
 * Each line gets data-start-beat / data-end-beat / data-factor (its glow in the timeline: glowFx "sweep").
 * @param steps the timeline steps ({ x, beat }: x in CSS px from the svg's left edge)
 */
export function drawWordLines(containerEl, steps, tempoWords) {
  const svg = containerEl && containerEl.querySelector("svg");
  if (!svg) return;
  for (const old of svg.querySelectorAll(".echo-word-line")) old.parentNode.removeChild(old);
  // words moved up by an earlier build go back first (the timeline is rebuilt on the same drawing)
  for (const t of svg.querySelectorAll(`[${ORIG_TRANSFORM}]`)) {
    const orig = t.getAttribute(ORIG_TRANSFORM);
    if (orig) t.setAttribute("transform", orig);
    else t.removeAttribute("transform");
    t.removeAttribute(ORIG_TRANSFORM);
  }
  const lines = (tempoWords && tempoWords.lines) || [];
  if (!lines.length || !steps || !steps.length) return;
  const svgRect = svg.getBoundingClientRect();
  if (!svgRect.width) return;
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const kSvg = vb && vb.width > 0 ? vb.width / svgRect.width : 1; // CSS px -> user units of the svg
  const texts = [...svg.querySelectorAll("text")].filter((t) => t.getAttribute("display") !== "none");
  const xAtBeat = (beat) => {
    const s = steps.find((st) => st.beat >= beat - 1e-6);
    if (s) return s.x - 4;
    return steps[steps.length - 1].x + 24;
  };
  // barlines and clef / key / time changes (svg-relative CSS px): a line that stops at the end of a bar ends
  // before them, as in MuseScore — not at the first note of the next bar (it ran into "Tempo I")
  const breaks = [...svg.querySelectorAll("g.vf-stavebarline, g.vf-clef, g.vf-keysignature, g.vf-timesignature")]
    .map((b) => b.getBoundingClientRect())
    .filter((r) => r.width > 0 || r.height > 0)
    .map((r) => r.left - svgRect.left);
  const xEndAtBeat = (beat) => {
    const i = steps.findIndex((st) => st.beat >= beat - 1e-6);
    const prev = i > 0 ? steps[i - 1] : i < 0 ? steps[steps.length - 1] : null;
    const to = i >= 0 ? steps[i].x - 4 : prev ? prev.x + 24 : 0;
    if (!prev) return to;
    let edge = to;
    for (const bx of breaks) if (bx > prev.x + 2 && bx < edge) edge = bx;
    return edge < to ? edge - 6 : to;
  };
  // staves (svg-relative CSS px), top to bottom, for lines without a word
  const staves = [...svg.querySelectorAll("g.vf-stave")].map((s) => s.getBoundingClientRect()).filter((r) => r.height > 0);
  const used = new Set();
  for (const line of lines) {
    const x0Target = xAtBeat(line.startBeat);
    const endPx = xEndAtBeat(line.endBeat);
    let best = null;
    if (line.text) {
      // the word OSMD drew, nearest to where the line starts
      const want = norm(line.text);
      let bestD = Infinity;
      for (const t of texts) {
        if (used.has(t)) continue;
        const txt = norm(t.textContent);
        if (!txt || !(want.startsWith(txt) || txt.startsWith(want))) continue;
        const r = t.getBoundingClientRect();
        const d = Math.abs(r.left - svgRect.left - x0Target);
        if (d < bestD) { bestD = d; best = t; }
      }
      if (!best || bestD > 200) best = null;
    }
    let startPx, lineY, x0, ref; // ref: { k, kY, size } of the word, or of the staff
    let lift = 0;
    if (best) {
      used.add(best);
      const r = best.getBoundingClientRect();
      let bb;
      try { bb = best.getBBox(); } catch (_) { continue; }
      if (!(bb.width > 0) || !(r.width > 0)) continue;
      startPx = r.right - svgRect.left + 5;
      x0 = r.right + 5;
      lineY = r.top + r.height * 0.62; // screen px
      ref = { word: best, r, bb, size: r.height };
    } else {
      // a line without a word: from its first note, over (under) its staff
      startPx = x0Target;
      x0 = svgRect.left + startPx;
      const cand = staves.filter((s) => s.right > x0 && s.left < x0 + 1);
      const sorted = (cand.length ? cand : staves).slice().sort((a, b) => a.top - b.top);
      const st = sorted[Math.min(sorted.length - 1, line.staff || 0)];
      if (!st) continue;
      lineY = line.below ? st.bottom + st.height * 0.6 : st.top - st.height * 0.6;
      ref = { word: null, size: st.height * 0.5 };
    }
    if (!(endPx > startPx + 4)) continue;
    const x1 = svgRect.left + endPx;
    // never through the notes: when a stem, beam, flag or note head under the line reaches that high, the line
    // (and its word) moves up above them — below them for a line under the staff
    const gap = ref.size * 0.3;
    const obstacles = [];
    for (const o of svg.querySelectorAll(OBSTACLES)) {
      const or = o.getBoundingClientRect();
      if (or.width || or.height) if (or.right > x0 && or.left < x1) obstacles.push(or);
    }
    const startY = lineY;
    for (let pass = 0; pass < 12; pass++) {
      let edge = line.below ? -Infinity : Infinity;
      for (const or of obstacles) {
        if (!(or.top < lineY + gap && or.bottom > lineY - gap)) continue;
        edge = line.below ? Math.max(edge, or.bottom) : Math.min(edge, or.top);
      }
      if (!Number.isFinite(edge)) break;
      lineY = line.below ? edge + gap : edge - gap;
    }
    lift = startY - lineY; // screen px the line went up
    if (best && lift > 0.5) {
      const kY = ref.bb.height > 0 && ref.r.height > 0 ? ref.bb.height / ref.r.height : kSvg;
      const orig = best.getAttribute(ORIG_TRANSFORM) ?? best.getAttribute("transform") ?? "";
      best.setAttribute(ORIG_TRANSFORM, orig);
      best.setAttribute("transform", `translate(0 ${-lift * kY}) ${orig}`.trim());
    }
    // a word in the way at the line's height ("Tempo I" starts a little before its barline): the line stops short of it
    let stopPx = endPx;
    for (const t of texts) {
      if (t === best) continue;
      const tr = t.getBoundingClientRect();
      if (!(tr.width > 0) || !(tr.top < lineY + gap && tr.bottom > lineY - gap)) continue;
      const left = tr.left - svgRect.left;
      if (left > startPx + 8 && left - 6 < stopPx) stopPx = left - 6;
    }
    // in the svg's own user units (the line is a child of the svg root)
    const ux0 = startPx * kSvg + (vb ? vb.x : 0);
    const ux1 = stopPx * kSvg + (vb ? vb.x : 0);
    const uy = (lineY - svgRect.top) * kSvg + (vb ? vb.y : 0);
    const em = ref.size * kSvg; // the word's height, user units
    const hook = (h, len) => (h === "up" ? -len : h === "down" ? len : 0);
    const hookLen = ((line.endLength || 15) / 10) * 10 * 0.6; // tenths -> staff spaces (10 units)
    const h0 = hook(line.startHook, hookLen), h1 = hook(line.endHook, hookLen);
    let d = `M${ux0.toFixed(2)} ${(uy + h0).toFixed(2)}`;
    if (h0) d += ` L${ux0.toFixed(2)} ${uy.toFixed(2)}`;
    d += ` L${ux1.toFixed(2)} ${uy.toFixed(2)}`;
    if (h1) d += ` L${ux1.toFixed(2)} ${(uy + h1).toFixed(2)}`;
    const el = document.createElementNS(SVG_NS, "path");
    el.setAttribute("class", "echo-word-line");
    el.setAttribute("d", d);
    el.setAttribute("fill", "none");
    el.setAttribute("stroke", "#000000");
    el.setAttribute("stroke-width", String(Math.max(0.8, em * 0.07)));
    const type = line.type || "dashed";
    if (type === "dashed") el.setAttribute("stroke-dasharray", `${(em * 0.32).toFixed(2)} ${(em * 0.32).toFixed(2)}`);
    else if (type === "dotted") {
      el.setAttribute("stroke-dasharray", `0.01 ${(em * 0.3).toFixed(2)}`);
      el.setAttribute("stroke-linecap", "round");
      el.setAttribute("stroke-width", String(Math.max(1.2, em * 0.1)));
    }
    el.setAttribute("data-start-beat", String(line.startBeat));
    el.setAttribute("data-end-beat", String(line.endBeat));
    if (typeof line.factor === "number") el.setAttribute("data-factor", String(line.factor));
    svg.appendChild(el);
  }
}
