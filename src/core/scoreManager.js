import * as OSMDModule from "opensheetmusicdisplay";
import { SCORE_FONT, ensureScoreFont } from "./scoreFont.js";
import { readMusicXmlText, parseTempoWords, joinTempoMarks, prepareSlurs } from "./tempoWords.js";
import { prepareSymbols, drawMusicText } from "./symbols.js";
import { parseForm } from "./form.js";

const OpenSheetMusicDisplay =
  OSMDModule.OpenSheetMusicDisplay ||
  (OSMDModule.default && OSMDModule.default.OpenSheetMusicDisplay) ||
  OSMDModule.default;

// Patch for OSMD's internal "start index of line is greater than the end index" error (zero-width containers).
function applyOSMDPatch() {
  const Calc =
    OSMDModule.SkyBottomLineCalculator ||
    (OSMDModule.default && OSMDModule.default.SkyBottomLineCalculator) ||
    (typeof window !== "undefined" && window.opensheetmusicdisplay && window.opensheetmusicdisplay.SkyBottomLineCalculator);

  if (Calc && Calc.prototype && !Calc.prototype._isEchoNotesPatched) {
    Calc.prototype.updateInRange = function (t, e = 0, i = t ? t.length : 0, s = 0) {
      if (!t || t.length === 0) return;
      let start = Math.floor(e * this.SamplingUnit);
      let end = Math.ceil(i * this.SamplingUnit);

      if (end < start) {
        const temp = start;
        start = end;
        end = temp;
      }

      start = Math.max(0, start);
      end = Math.min(t.length, end);

      for (let n = start; n < end; n++) {
        t[n] = Math.abs(s) > Math.abs(t[n]) ? s : t[n];
      }
    };
    Calc.prototype._isEchoNotesPatched = true;
  }
}

applyOSMDPatch();

export class ScoreManager {
  constructor(containerEl) {
    this.containerEl = containerEl;
    applyOSMDPatch();

    this.osmd = new OpenSheetMusicDisplay(containerEl, {
      autoResize: false,
      backend: "svg",
      drawingParameters: "default",
      renderSingleHorizontalStaffline: true, // CRITICAL: one continuous line
      drawPartNames: false,
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawLyricist: false,
      drawCredits: false,
      drawFingerings: true, // as written (MuseScore: above the upper voice, below the lower one)
      drawMeasureNumbers: false, // never in the video
      defaultFontFamily: SCORE_FONT // MuseScore's text font, notation only
    });

    this.fingerings = true;
    this.tempoWords = { ramps: [], resets: [], tempos: [], lines: [], marks: [] };
    this.symbols = { marks: [], keyShifts: [], octave22: [] }; // symbols.js
    this.form = null; // repeats, voltas, D.C. / D.S. in played order (form.js); null: played as written
    this._applyRules();
    this.currentZoom = 0.7;
  }

  _applyRules() {
    const r = this.osmd.rules;
    if (!r) return;
    r.RenderSingleHorizontalStaffline = true;
    // CRITICAL: default 32767 breaks long pieces onto a second line the strip can't show (SVG has no such limit).
    r.SheetMaximumWidth = 1e7;
    r.RenderCredits = false;
    r.RenderTitle = false;
    r.RenderSubtitle = false;
    r.RenderComposer = false;
    r.RenderLyricist = false;
    r.RenderPartNames = false;
    r.RenderMeasureNumbers = false; // never in the video
    r.RenderFingerings = this.fingerings;
    r.DefaultFontFamily = SCORE_FONT;
    r.VexFlowTextFontFamily = SCORE_FONT; // metronome marks, fingerings left or right of notes …
  }

  // 70 or 0.7 → ratio in 0.2…3.0
  _normalizeZoom(zoom) {
    let z = Number(zoom);
    if (!Number.isFinite(z) || z <= 0) z = 0.7;
    if (z > 5) z = z / 100;
    return Math.min(3.0, Math.max(0.2, z));
  }

  // Reads UTF-8 / UTF-16 text; returns null for a compressed .mxl (ZIP), which OSMD opens itself as a Blob.
  async _readXmlText(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    if (buf.length > 1 && buf[0] === 0x50 && buf[1] === 0x4b) return null;

    let text;
    if (buf.length > 1 && buf[0] === 0xff && buf[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buf);
    else if (buf.length > 1 && buf[0] === 0xfe && buf[1] === 0xff) text = new TextDecoder("utf-16be").decode(buf);
    else text = new TextDecoder("utf-8").decode(buf);

    return text
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .trim();
  }

  async loadFromFile(file, zoom = 0.7, { fingerings = this.fingerings } = {}) {
    this.fingerings = !!fingerings;
    this.currentZoom = this._normalizeZoom(zoom);
    this.osmd.zoom = this.currentZoom;

    let cleanXml;
    try {
      cleanXml = await this._readXmlText(file);
    } catch (error) {
      throw new Error("MusicXML: " + error.message);
    }
    const isMxl = cleanXml === null;

    // read from the XML itself: rit. / rall. / accel. / a tempo (OSMD does not time them), tempo marks of words and
    // a metronome mark, how the score numbers its bars
    let xmlText = null;
    try {
      xmlText = isMxl ? await readMusicXmlText(file) : cleanXml;
    } catch (err) {
      console.warn("[score xml] not read:", err && err.message);
    }
    this.tempoWords = { ramps: [], resets: [], tempos: [], lines: [], marks: [] };
    try {
      if (xmlText) this.tempoWords = parseTempoWords(xmlText);
    } catch (err) {
      console.warn("[tempo words] not read:", err && err.message);
    }
    this.form = null;
    try {
      if (xmlText) this.form = parseForm(xmlText);
    } catch (err) {
      console.warn("[form] not read:", err && err.message);
    }

    try {
      await ensureScoreFont(); // text widths are measured during layout
      this._applyRules();
      // slurs between voices / staves are drawn by the timeline, not by OSMD (prepareSlurs)
      // marks OSMD leaves out (drawn by the timeline), and a 22ma OSMD can't lay out
      let laidOut = xmlText;
      this.symbols = { marks: [], keyShifts: [], octave22: [] };
      try {
        if (xmlText) { this.symbols = prepareSymbols(xmlText); laidOut = this.symbols.xml; }
      } catch (err) { console.warn("[symbols]", err && err.message); }
      let slurs = { xml: null, crossSlurs: [] };
      try { if (laidOut) slurs = prepareSlurs(laidOut); } catch (err) { console.warn("[slurs]", err && err.message); }
      this.crossSlurs = slurs.crossSlurs;
      const fixed = slurs.xml || laidOut;
      const source = fixed && fixed !== xmlText ? fixed : isMxl ? file : cleanXml;
      await this.osmd.load(source, file.name);
      // CRITICAL: load() resets the zoom — set it again AFTER loading.
      this.osmd.zoom = this.currentZoom;
      this._applyRules();
      await this.osmd.render();
      this._fixSvgSize();
      this._joinTempoMarks();
      return this.osmd;
    } catch (error) {
      console.error("OSMD load error:", error);
      const err = new Error(error && error.message ? error.message : String(error));
      if (isMxl) err.code = "MXL_FAILED";
      throw err;
    }
  }

  /** Tempo written in the score (quarter BPM): { hasInfo, startBpm, changes: [{ beat, bpm }] } (measure starts). */
  getScoreTempo() {
    const sheet = this.osmd && this.osmd.Sheet;
    if (!sheet) return null;
    // preferred: the tempos read from the XML (core/tempoWords.js) — right choice when several marks share a
    // spot, and changes in the middle of a measure too
    const tw = this.tempoWords && this.tempoWords.tempos;
    if (tw && tw.length) {
      const startBpm = tw[0].beat <= 1e-6 ? tw[0].bpm : Number(sheet.DefaultStartTempoInBpm) || tw[0].bpm;
      const changes = [];
      let prev = startBpm;
      for (const t of tw) {
        if (t.beat <= 1e-6) continue;
        if (Math.abs(t.bpm - prev) > 0.01) { changes.push({ beat: t.beat, bpm: t.bpm }); prev = t.bpm; }
      }
      return { hasInfo: true, startBpm, changes };
    }
    const startBpm = Number(sheet.DefaultStartTempoInBpm) || 0;
    const changes = [];
    let prev = startBpm;
    for (const m of sheet.SourceMeasures || []) {
      const bpm = Number(m.TempoInBPM) || 0;
      const ts = m.AbsoluteTimestamp;
      if (bpm > 0 && ts && Math.abs(bpm - prev) > 0.01) {
        changes.push({ beat: ts.RealValue * 4, bpm });
        prev = bpm;
      }
    }
    return { hasInfo: !!sheet.HasBPMInfo, startBpm, changes };
  }

  /** New note size (and fingerings on / off: that needs the score laid out again, not only redrawn). */
  async setZoom(zoom, { fingerings } = {}) {
    this.currentZoom = this._normalizeZoom(zoom);
    this.osmd.zoom = this.currentZoom;
    const relayout = typeof fingerings === "boolean" && fingerings !== this.fingerings;
    if (typeof fingerings === "boolean") this.fingerings = fingerings;
    this._applyRules();
    if (relayout) this.osmd.updateGraphic();
    await this.osmd.render();
    this._fixSvgSize();
    this._joinTempoMarks();
  }

  _joinTempoMarks() {
    try {
      // VexFlow puts a fully transparent copy of a clef change (fill #12345600) into the other staves to keep the
      // notes lined up; the dark theme and the video paint every glyph white, so a bass clef showed up in the
      // treble staff. The space stays, the invisible glyph goes.
      const svg = this.containerEl.querySelector("svg");
      if (svg) {
        for (const el of svg.querySelectorAll("[fill], [stroke]")) {
          const f = el.getAttribute("fill"), s = el.getAttribute("stroke");
          const clear = (c) => !c || c === "none" || /^#[0-9a-f]{6}00$/i.test(c) || /^#[0-9a-f]{3}0$/i.test(c);
          if ((/^#[0-9a-f]{6}00$/i.test(f || "") || /^#[0-9a-f]{3}0$/i.test(f || "")) && clear(s)) el.remove();
        }
      }
    } catch (err) {
      console.warn("[ghost glyphs]", err && err.message);
    }
    try {
      joinTempoMarks(this.containerEl, this.tempoWords && this.tempoWords.marks);
    } catch (err) {
      console.warn("[tempo marks]", err && err.message);
    }
    try {
      drawMusicText(this.containerEl.querySelector("svg")); // segno, coda, "♩ = ♩." written in the music font
    } catch (err) {
      console.warn("[music text]", err && err.message);
    }
  }

  /**
   * CRITICAL: the viewBox is the UNZOOMED size (width = viewBox × zoom). OSMD caps width at 32767 px;
   * restore the expected size only when the drawn one is smaller (never touch normal zoom levels).
   */
  _fixSvgSize() {
    const z = this.osmd.zoom || this.currentZoom || 1;
    for (const svg of this.containerEl.querySelectorAll("svg")) {
      const vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) continue;
      const w = Number(svg.getAttribute("width"));
      const expectedW = vb[2] * z;
      if (Number.isFinite(w) && w < expectedW - 1) {
        svg.setAttribute("width", String(expectedW));
        svg.setAttribute("height", String(vb[3] * z));
      }
    }
  }
}
