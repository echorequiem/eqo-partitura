// symbols.js — the music symbols OSMD 2.3.1 (VexFlow) leaves out or draws wrongly, drawn here as MuseScore 4 shows
// them. The glyphs are SMuFL outlines (smuflGlyphs.js: Leland, Bravura where Leland has none).
//
//   prepareSymbols(xml) — reads the marks from the MusicXML (OSMD drops most of them) and fixes what OSMD can't
//                         lay out (22ma: OSMD throws on it, the whole score failed to open)
//   drawMusicText(svg)  — text with SMuFL characters (MuseScore 4.7 writes segno / coda / metric modulations so):
//                         the score's text font has no such characters, they showed as empty boxes
//   drawNoteSymbols()   — fermata shapes, stress / unstress, spiccato, open string, thumb position, caesura,
//                         Haydn ornament, shake, vertical turn, schleifer — at their notes (timelineBuilder)
//   symbolFx()          — which glow each note's marks get (glowFx.js)
import { GLYPHS } from "./smuflGlyphs.js";

const SVG_NS = "http://www.w3.org/2000/svg";
export const SYM_CLASS = "echo-sym"; // everything drawn here (removed before drawing again)
const HIDDEN = "data-echo-hidden"; // an OSMD element hidden here (shown again before drawing again)

// fermata shape (MusicXML) → glyph name without Above / Below
const FERMATA_GLYPH = {
  normal: "fermata", angled: "fermataShort", "double-angled": "fermataVeryShort", square: "fermataLong",
  "double-square": "fermataVeryLong", "double-dot": "fermataLongHenze", "half-curve": "fermataShortHenze", curlew: "curlew"
};
// marks OSMD does not draw: MusicXML element → [glyph above, glyph below, kind]
const MISSING = {
  stress: ["articStressAbove", "articStressBelow", "accent"],
  unstress: ["articUnstressAbove", "articUnstressBelow", "accent"],
  spiccato: ["articStaccatissimoStrokeAbove", "articStaccatissimoStrokeBelow", "short"],
  "open-string": ["brassMuteOpen", "brassMuteOpen", "tech"],
  "thumb-position": ["stringsThumbPosition", "stringsThumbPosition", "tech"],
  haydn: ["ornamentHaydn", "ornamentHaydn", "ornament"],
  shake: ["ornamentShake3", "ornamentShake3", "ornament"],
  "vertical-turn": ["ornamentTurnUp", "ornamentTurnUp", "ornament"],
  schleifer: ["ornamentPrecompSlide", "ornamentPrecompSlide", "ornament"]
};
// marks OSMD draws itself — only their kind matters here (the glow they get)
const DRAWN_KIND = {
  accent: "accent", "strong-accent": "accent", "detached-legato": "short", staccato: "short", staccatissimo: "short",
  tenuto: "steady", "breath-mark": "breath", caesura: "breath", "soft-accent": "accent", scoop: "ornament", plop: "ornament",
  doit: "ornament", falloff: "ornament", "trill-mark": "trill", turn: "ornament", "inverted-turn": "ornament",
  "delayed-turn": "ornament", "delayed-inverted-turn": "ornament", mordent: "ornament", "inverted-mordent": "ornament",
  tremolo: "tremolo", arpeggiate: "arpeggio", "non-arpeggiate": "arpeggio"
};

// SMuFL characters that may come inside text (MuseScore 4.7): glyph name, and whether it stands on its own
const TEXT_GLYPHS = {
  0xe047: "segno", 0xe048: "coda", 0xe049: "coda", 0xeca2: "metNoteWhole", 0xeca3: "metNoteHalfUp", 0xeca4: "metNoteHalfUp",
  0xeca5: "metNoteQuarterUp", 0xeca6: "metNoteQuarterUp", 0xeca7: "metNote8thUp", 0xeca8: "metNote8thUp",
  0xeca9: "metNote16thUp", 0xecaa: "metNote16thUp", 0xecb7: "metAugmentationDot"
};

const num = (el, sel) => Number(((el && el.querySelector(sel)) || {}).textContent) || 0;
const round4 = (b) => Math.round(b * 1e4) / 1e4;

/**
 * Marks of the notes, read from the XML, and the XML OSMD can lay out.
 * @returns {{ xml: string, marks: { beat, staff, voice, name, kind, glyph?, below, shape? }[],
 *             keyShifts: { staff, startBeat, endBeat, semis }[], octave22: { staff, startBeat, endBeat }[] }}
 */
export function prepareSymbols(xmlText) {
  const out = { xml: xmlText, marks: [], keyShifts: [], octave22: [] };
  if (!xmlText) return out;
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) return out;
  let changed = false;
  // OSMD breaks ALL secondary beams of a note whose 3rd / 4th beam ends while the 1st goes on (8th + 64th 64th
  // 32nd 16th: the 32nd and the 16th got only stubs, like dotted notes). Only the end of the 2nd beam is a real
  // break; VexFlow draws the shorter beams from the note values by itself, so those "end"s are dropped.
  for (const note of doc.querySelectorAll("note")) {
    const beams = [...note.children].filter((c) => c.tagName === "beam");
    if (beams.length < 3) continue;
    const level = (n) => beams.find((b) => (b.getAttribute("number") || "1") === n);
    const b1 = level("1"), b2 = level("2");
    if (!b1 || b1.textContent.trim() !== "continue" || !b2 || b2.textContent.trim() === "end") continue;
    for (const b of beams) {
      if (Number(b.getAttribute("number")) >= 3 && b.textContent.trim() === "end") { b.remove(); changed = true; }
    }
  }
  let staffBase = 0; // staves of the parts before (OSMD numbers the staves of all parts in one row)
  for (const part of doc.querySelectorAll("part")) {
    let staves = 1;
    let divisions = 1;
    let measureStart = 0;
    const open22 = new Map(); // "staff|number" → { staff, startBeat }
    for (const measure of part.children) {
      if (measure.tagName !== "measure") continue;
      let cursor = 0, maxCursor = 0, noteStart = 0;
      for (const el of measure.children) {
        const tag = el.tagName;
        const dur = num(el, ":scope > duration");
        if (tag === "attributes") {
          const d = el.querySelector("divisions");
          if (d) divisions = Number(d.textContent) || divisions;
          const sv = el.querySelector("staves");
          if (sv) staves = Math.max(staves, Number(sv.textContent) || 1);
        } else if (tag === "backup") cursor -= dur;
        else if (tag === "forward") cursor += dur;
        else if (tag === "direction") {
          const beat = measureStart + (cursor + num(el, ":scope > offset")) / divisions;
          // words in the music font (MuseScore 4.7: "♩" + " = " + "♩." of a metric modulation, each its own
          // <words>): OSMD keeps only part of them — one <words> with the whole text, drawn by drawMusicText
          for (const dt of el.querySelectorAll(":scope > direction-type")) {
            const ws = [...dt.children].filter((c) => c.tagName === "words");
            if (ws.length < 2 || !ws.some((w) => /[\uE000-\uF8FF]/.test(w.textContent))) continue;
            ws[0].textContent = ws.map((w) => w.textContent).join("");
            ws.slice(1).forEach((w) => w.remove());
            changed = true;
          }
          const staff = staffBase + Math.max(0, (num(el, ":scope > staff") || 1) - 1);
          // 22ma / 22mb: OSMD 2.3.1 throws on size 22 (ArgumentOutOfRange) and the score did not open. It is laid
          // out as a 15ma here with its notes an octave lower (MusicXML writes the sounding pitch): they stand where
          // MuseScore puts them; the label is changed back to 22 (drawNoteSymbols) and the keys sound right (keyShifts).
          for (const os of el.querySelectorAll("direction-type > octave-shift")) {
            if (os.getAttribute("size") !== "22") continue;
            const key = staff + "|" + (os.getAttribute("number") || "1");
            const type = os.getAttribute("type");
            os.setAttribute("size", "15");
            changed = true;
            if (type === "stop") {
              const o = open22.get(key);
              if (o) { open22.delete(key); out.octave22.push({ ...o, endBeat: beat }); }
            } else open22.set(key, { staff, startBeat: beat, semis: type === "up" ? -12 : 12 });
          }
        } else if (tag === "note") {
          const isChord = !!el.querySelector(":scope > chord");
          const isGrace = !!el.querySelector(":scope > grace");
          if (!isChord && !isGrace) noteStart = cursor;
          const beat = round4(measureStart + noteStart / divisions);
          const staff = staffBase + Math.max(0, (num(el, ":scope > staff") || 1) - 1);
          const voice = num(el, ":scope > voice") || 1;
          // notes under a 22ma: an octave towards the staff (see above)
          for (const o of open22.values()) {
            if (o.staff !== staff) continue;
            const oct = el.querySelector(":scope > pitch > octave");
            if (oct) { oct.textContent = String(Number(oct.textContent) + (o.semis > 0 ? -1 : 1)); changed = true; }
          }
          if (!isGrace) {
            const at = { beat, staff, voice };
            for (const n of el.querySelectorAll(":scope > notations")) {
              for (const f of n.querySelectorAll(":scope > fermata")) {
                const shape = (f.textContent || "").trim() || "normal";
                out.marks.push({ ...at, name: "fermata", kind: "fermata", shape, below: f.getAttribute("type") === "inverted" });
              }
              for (const c of n.querySelectorAll(":scope > articulations > *, :scope > technical > *, :scope > ornaments > *, :scope > arpeggiate, :scope > non-arpeggiate")) {
                const name = c.tagName;
                const below = c.getAttribute("placement") === "below";
                const miss = MISSING[name];
                if (miss) out.marks.push({ ...at, name, kind: miss[2], glyph: miss[below ? 1 : 0], below });
                else if (name === "caesura") out.marks.push({ ...at, name, kind: "breath", glyph: "caesura", below: false });
                else if (DRAWN_KIND[name]) out.marks.push({ ...at, name, kind: DRAWN_KIND[name], below });
              }
            }
          }
          if (!isChord && !isGrace) cursor += dur;
        }
        if (cursor > maxCursor) maxCursor = cursor;
      }
      const measureEnd = measureStart + maxCursor / divisions;
      measureStart = measureEnd;
    }
    for (const o of open22.values()) out.octave22.push({ ...o, endBeat: measureStart }); // never stopped
    staffBase += staves;
  }
  out.keyShifts = out.octave22.map((o) => ({ staff: o.staff, startBeat: o.startBeat, endBeat: o.endBeat, semis: o.semis }));
  if (changed) out.xml = new XMLSerializer().serializeToString(doc);
  return out;
}

// --- drawing ---
function glyphPath(doc, name, ox, oy, scale = 1, cls = "") {
  const g = GLYPHS[name];
  if (!g) return null;
  const p = doc.createElementNS(SVG_NS, "path");
  p.setAttribute("d", g.d);
  p.setAttribute("fill", "#000000");
  p.setAttribute("stroke", "none");
  p.setAttribute("class", `${SYM_CLASS}${cls ? " " + cls : ""}`);
  p.setAttribute("transform", `translate(${ox.toFixed(2)} ${oy.toFixed(2)})${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ""}`);
  return p;
}

/** Removes what an earlier pass drew and shows what it hid (the timeline is rebuilt on the same drawing). */
export function clearSymbols(svg) {
  for (const el of svg.querySelectorAll("." + SYM_CLASS)) {
    if (el.closest("[data-echo-text]")) continue; // music text: drawn once per layout (drawMusicText)
    el.remove();
  }
  for (const el of svg.querySelectorAll(`[${HIDDEN}="note"]`)) { el.removeAttribute("display"); el.removeAttribute(HIDDEN); }
}

/**
 * Text with SMuFL characters (segno, coda, metronome notes of a metric modulation "♩ = ♩."): the characters are
 * drawn as glyphs, the rest stays text. Run once after each layout (scoreManager), after joinTempoMarks.
 */
export function drawMusicText(svg) {
  if (!svg) return;
  const doc = svg.ownerDocument;
  for (const t of [...svg.querySelectorAll("text")]) {
    const s = t.textContent || "";
    if (!/[\uE000-\uF8FF]/.test(s) || t.closest("." + SYM_CLASS)) continue;
    const em = parseFloat(t.getAttribute("font-size")) * (/pt$/.test(t.getAttribute("font-size") || "") ? 4 / 3 : 1) || 20;
    const x0 = Number(t.getAttribute("x")) || 0;
    const y0 = Number(t.getAttribute("y")) || 0;
    const chars = [...s];
    const alone = chars.every((c) => /[\uE000-\uF8FF\s]/.test(c));
    // a segno / coda on its own is drawn at staff size (as MuseScore does), metronome notes at the text's size
    const g = doc.createElementNS(SVG_NS, "g");
    g.setAttribute("class", `${SYM_CLASS} echo-music-text${alone ? " echo-signpost" : ""}`);
    g.setAttribute("data-echo-text", "1");
    let x = x0;
    let run = "";
    const flush = () => {
      if (!run) return;
      const tt = t.cloneNode(false);
      tt.textContent = run;
      tt.setAttribute("x", String(x));
      tt.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      tt.style.whiteSpace = "pre"; // " = " keeps its spaces
      g.appendChild(tt);
      let w = 0;
      try { w = tt.getComputedTextLength(); } catch (_) { w = 0; }
      if (!(w > 0)) w = run.length * em * 0.5;
      x += w;
      run = "";
    };
    // a temporary place in the drawing: text lengths are measured while it is built
    t.after(g);
    for (const c of chars) {
      const name = TEXT_GLYPHS[c.codePointAt(0)];
      if (!name) { if (!/[\uE000-\uF8FF]/.test(c)) run += c; continue; }
      flush();
      const scale = alone ? 1 : em / 46;
      const gl = GLYPHS[name];
      if (name === "metAugmentationDot") x += em * 0.12;
      const p = glyphPath(doc, name, x - gl.box[0] * scale, y0, scale);
      g.appendChild(p);
      x += (gl.box[2] - gl.box[0]) * scale + (name === "metAugmentationDot" ? 0 : em * 0.08);
    }
    flush();
    t.setAttribute("display", "none");
    t.setAttribute(HIDDEN, "text");
  }
}

/**
 * Draws the marks OSMD leaves out, at their notes, and gives OSMD's fermata the shape written in the score.
 * @param place (beat, staff, voice) → { group, heads } of the drawn note (timelineBuilder), or null
 * @param kRatio CSS px → SVG user units ({ k, ox, oy })
 */
export function drawNoteSymbols(svg, marks, place, conv) {
  if (!svg || !marks || !marks.length) return;
  const doc = svg.ownerDocument;
  const staves = [...svg.querySelectorAll("g.vf-stave")].map((s) => { try { return s.getBBox(); } catch (_) { return null; } }).filter(Boolean);
  const staffTopAt = (x, y) => {
    let best = null, bd = Infinity;
    for (const b of staves) {
      if (x < b.x - 2 || x > b.x + b.width + 2) continue;
      const d = y < b.y ? b.y - y : y > b.y + b.height ? y - b.y - b.height : 0;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const stack = new Map(); // group → { top, bottom } so far (marks above / below one another)
  for (const m of marks) {
    const info = place(m);
    if (!info || !info.group) continue;
    const group = info.group;
    let mods = group.querySelector(":scope > g.vf-modifiers");
    if (!mods) {
      mods = doc.createElementNS(SVG_NS, "g");
      mods.setAttribute("class", "vf-modifiers");
      group.appendChild(mods);
    }
    const heads = info.heads;
    if (!heads) continue;
    const hx = (heads.x + heads.w / 2) * conv.k + conv.ox; // note head centre, user units
    let gb;
    try { gb = group.getBBox(); } catch (_) { continue; }
    let st = stack.get(group);
    if (!st) { st = { top: gb.y, bottom: gb.y + gb.height }; stack.set(group, st); }

    if (m.name === "fermata") {
      const want = FERMATA_GLYPH[m.shape] || "fermata";
      if (want === "fermata") continue; // OSMD's own is right
      // OSMD's fermata: the widest mark of the note on that side
      let osmd = null, ow = 0, obb = null;
      for (const p of mods.querySelectorAll(":scope > path:not([class])")) {
        let b;
        try { b = p.getBBox(); } catch (_) { continue; }
        const isBelow = b.y > (heads.top + heads.bottom) / 2 * conv.k + conv.oy;
        if (b.width > 16 && b.width > ow && isBelow === m.below) { ow = b.width; osmd = p; obb = b; }
      }
      const name = want === "curlew" ? "curlew" : want + (m.below ? "Below" : "Above");
      const gl = GLYPHS[name];
      if (!gl) continue;
      let ox, oy;
      if (osmd) {
        osmd.setAttribute("display", "none");
        osmd.setAttribute(HIDDEN, "note");
        ox = obb.x + obb.width / 2 - (gl.box[0] + gl.box[2]) / 2;
        oy = m.below ? obb.y - gl.box[1] : obb.y + obb.height - gl.box[3];
      } else {
        ox = hx - (gl.box[0] + gl.box[2]) / 2;
        oy = m.below ? st.bottom + 4 - gl.box[1] : st.top - 4 - gl.box[3];
      }
      const p = glyphPath(doc, name, ox, oy, 1, "echo-fermata");
      if (p) mods.appendChild(p);
      continue;
    }
    if (!m.glyph) continue;
    const gl = GLYPHS[m.glyph];
    if (!gl) continue;
    let ox, oy;
    if (m.name === "caesura") {
      // after the note, on the top line of its staff
      const stv = staffTopAt(hx, gb.y + gb.height / 2);
      ox = gb.x + gb.width + 6 - gl.box[0];
      oy = (stv ? stv.y + 10 : gb.y) - gl.box[3] + 2;
    } else if (m.below) {
      ox = hx - (gl.box[0] + gl.box[2]) / 2;
      oy = st.bottom + 4 - gl.box[1];
      st.bottom = oy + gl.box[3];
    } else {
      // above the note (and above the staff's top line when it sits inside the staff, like MuseScore's ornaments)
      const stv = staffTopAt(hx, gb.y + gb.height / 2);
      let bottom = st.top - 4;
      if (m.kind === "ornament" && stv) bottom = Math.min(bottom, stv.y - 6);
      ox = hx - (gl.box[0] + gl.box[2]) / 2;
      oy = bottom - gl.box[3];
      st.top = oy + gl.box[1];
    }
    const p = glyphPath(doc, m.glyph, ox, oy, 1);
    if (p) mods.appendChild(p);
  }
}

/** 22ma / 22mb laid out as 15 (prepareSymbols): their label says 22 again. x range in CSS px. */
export function relabelOctave22(svg, ranges) {
  if (!svg || !ranges || !ranges.length) return;
  const svgRect = svg.getBoundingClientRect();
  for (const br of svg.querySelectorAll("g.vf-textbracket")) {
    const t = br.querySelector("text");
    if (!t || t.textContent.trim() !== "15") continue;
    const r = br.getBoundingClientRect();
    const x = r.left - svgRect.left;
    const y = r.top - svgRect.top + r.height / 2;
    if (!ranges.some((g) => x >= g.x0 - 30 && x <= g.x1 + 10 && (g.y === null || Math.abs(y - g.y) < 200))) continue;
    t.textContent = "22";
  }
}

/** The glow kind of a note's marks (glowFx.js), from the marks written on it. */
export function marksFx(kinds) {
  if (!kinds || !kinds.size) return "glint";
  if (kinds.has("tremolo")) return "tremolo";
  if (kinds.has("accent")) return "punch";
  if (kinds.has("short")) return "pop";
  if (kinds.has("ornament")) return "wiggle";
  if (kinds.has("breath")) return "exhale";
  if (kinds.has("steady")) return null;
  return "glint";
}

// --- barlines under text between the staves ---
const CUT = "echo-cut";

/**
 * A barline that runs from one staff to the next (a piano's) is broken where text stands between the staves,
 * as MuseScore does, so the text stays readable ("poco a poco più mosso" over a barline was struck through).
 * Run after everything that moves text (drawWordLines); the cuts of an earlier run are undone first.
 */
export function cutBarlines(svg) {
  if (!svg) return;
  for (const el of svg.querySelectorAll("." + CUT)) el.remove();
  for (const el of svg.querySelectorAll(`[${HIDDEN}="cut"]`)) { el.removeAttribute("display"); el.removeAttribute(HIDDEN); }
  const svgRect = svg.getBoundingClientRect();
  if (!svgRect.width) return;
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const k = vb && vb.width > 0 ? vb.width / svgRect.width : 1;
  const oy = vb ? vb.y : 0;
  const ox = vb ? vb.x : 0;
  // text boxes in user units
  const boxes = [];
  for (const t of svg.querySelectorAll("text, g.echo-music-text")) {
    if (t.closest("[display='none']")) continue;
    const r = t.getBoundingClientRect();
    if (!(r.width > 0)) continue;
    boxes.push({ x0: (r.left - svgRect.left) * k + ox, x1: (r.right - svgRect.left) * k + ox, y0: (r.top - svgRect.top) * k + oy, y1: (r.bottom - svgRect.top) * k + oy });
  }
  if (!boxes.length) return;
  const PAD = 2.5; // user units of clear space above and below the text
  // the barline from staff to staff (VexFlow draws it as a connector; the barlines in each staff stay whole)
  for (const rect of svg.querySelectorAll("g.vf-connector > rect")) {
    const x = Number(rect.getAttribute("x")), y = Number(rect.getAttribute("y"));
    const w = Number(rect.getAttribute("width")), h = Number(rect.getAttribute("height"));
    if (![x, y, w, h].every(Number.isFinite) || !(h > 0)) continue;
    const gaps = boxes
      .filter((b) => b.x1 > x - 1 && b.x0 < x + w + 1 && b.y1 > y && b.y0 < y + h)
      .map((b) => [Math.max(y, b.y0 - PAD), Math.min(y + h, b.y1 + PAD)])
      .sort((a, b) => a[0] - b[0]);
    if (!gaps.length) continue;
    const parts = [];
    let from = y;
    for (const [g0, g1] of gaps) {
      if (g0 > from) parts.push([from, g0]);
      from = Math.max(from, g1);
    }
    if (y + h > from) parts.push([from, y + h]);
    rect.setAttribute("display", "none");
    rect.setAttribute(HIDDEN, "cut");
    for (const [a, b] of parts) {
      if (b - a < 0.5) continue;
      const piece = rect.cloneNode(false);
      piece.removeAttribute("display");
      piece.removeAttribute(HIDDEN);
      piece.setAttribute("y", String(a));
      piece.setAttribute("height", String(b - a));
      piece.classList.add(CUT);
      rect.after(piece);
    }
  }
}
