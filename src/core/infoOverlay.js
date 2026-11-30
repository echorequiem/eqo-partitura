// infoOverlay.js — optional live values in a corner of the video, set in type rather than in boxes:
//   Notes: 524          (note heads sounded so far — the large line)
//   Speed: 5 n/s        (note heads struck in the last whole second, so it changes once a second)
//   Tempo: ♩ 82         (the tempo heard right now, rit. / accel. included)
// Italic Edwin — MuseScore's text font, the one of the words in the score (bundled; ♩ comes from Cormorant) —
// soft white with a dark shadow so it reads on any background — no box, no glow. Drawn by the same function in
// the page-3 preview (a canvas over the stage) and in the render, so both look alike.
import { SCORE_FONT, ensureScoreFont } from "./scoreFont.js";

export const INFO_CORNERS = ["tl", "tr", "bl", "br"];
export const DEFAULT_INFO = { notes: false, speed: false, bpm: false, corner: "tl" };
export const INFO_FONT = `"${SCORE_FONT}", "Cormorant Garamond Variable", Georgia, serif`;

/** Normalised overlay settings (older projects have none). */
export function normalizeInfo(s) {
  const o = s || {};
  return {
    notes: !!o.notes,
    speed: !!o.speed,
    bpm: !!o.bpm,
    corner: INFO_CORNERS.includes(o.corner) ? o.corner : DEFAULT_INFO.corner
  };
}

/** Box of the overlay's corner (for measuring how light the picture is there). */
export function infoCornerBox(W, H, corner) {
  const u = Math.min(W, H) / 1080;
  const w = Math.round(Math.min(W * 0.4, 520 * u));
  const h = Math.round(Math.min(H * 0.3, 200 * u));
  const x = corner === "tr" || corner === "br" ? W - w : 0;
  const y = corner === "bl" || corner === "br" ? H - h : 0;
  return { x, y, w, h };
}

/** Mean relative luminance 0..1 of RGBA pixel data (every 4th pixel). */
export function meanLuma(data) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 16) {
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    n++;
  }
  return n ? sum / n / 255 : 0;
}

export const infoActive = (info) => !!info && (info.notes || info.speed || info.bpm);

/** Loads the italic serif before the first frame (canvas text falls back silently otherwise). */
export function ensureInfoFont() {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  return Promise.all([
    ensureScoreFont(),
    document.fonts.load(`italic 400 40px "Cormorant Garamond Variable"`, "♩")
  ]).then(() => Promise.all([
    document.fonts.load(`italic 400 40px ${INFO_FONT}`),
    document.fonts.load(`italic 700 40px ${INFO_FONT}`)
  ])).catch(() => {});
}

/** Live values from the playback engine at time t. */
export function infoValues(pb, t) {
  const time = Math.max(0, Math.min(t, pb.totalDuration || 0));
  const played = pb.notesPlayedAt(time);
  const speed = pb.speedAt(time); // notes struck in the last whole second
  return { played, total: pb.totalNotes || 0, speed, bpm: pb.tempoAt(time) };
}

/**
 * @param info    overlay settings { notes, speed, bpm, corner }
 * @param vals    infoValues(…)
 * @param labels  { notes, speed, perSecond, tempo } in the interface language
 * @param tone    "light" type for dark pictures (default), "dark" type for light ones (paper, beige, white…)
 */
/** Size and place of the text block for n lines on a W × H frame (shared by drawing and infoReserve). */
function blockMetrics(W, H, n) {
  const u = Math.min(W, H) / 1080; // 1 at 1080p
  const big = 56 * u; // the first line (Edwin runs larger than Cormorant at the same size)
  const small = 36 * u; // the others
  const lead = 1.08;
  const sizes = Array.from({ length: n }, (_, i) => (i === 0 ? big : small));
  return { u, lead, sizes, marginX: 56 * u, marginY: 44 * u, blockH: sizes.reduce((a, s) => a + s * lead, 0) };
}

/**
 * Room the live info takes at the top or bottom of a W × H frame (px, with a small gap), so the score can stay
 * clear of it: { top, bottom } — one of them is 0.
 */
export function infoReserve(W, H, info) {
  if (!infoActive(info)) return { top: 0, bottom: 0 };
  const n = (info.notes ? 1 : 0) + (info.speed ? 1 : 0) + (info.bpm ? 1 : 0);
  const m = blockMetrics(W, H, n);
  const room = Math.ceil(m.marginY + m.blockH + 14 * m.u);
  return info.corner === "bl" || info.corner === "br" ? { top: 0, bottom: room } : { top: room, bottom: 0 };
}

export function drawInfoOverlay(ctx, W, H, info, vals, labels = {}, tone = "light") {
  const dark = tone === "dark";
  if (!infoActive(info) || !vals) return;
  const L = { notes: "Notes", speed: "Speed", perSecond: "n/s", tempo: "Tempo", ...labels };
  const lines = [];
  if (info.notes) lines.push(`${L.notes}: ${vals.played}`);
  if (info.speed) lines.push(`${L.speed}: ${Math.round(vals.speed)} ${L.perSecond}`);
  if (info.bpm && Number.isFinite(vals.bpm)) lines.push(`${L.tempo}: ♩ ${Math.round(vals.bpm)}`);
  if (!lines.length) return;

  const { u, lead, sizes, marginX, marginY, blockH } = blockMetrics(W, H, lines.length);
  const right = info.corner === "tr" || info.corner === "br";
  const bottom = info.corner === "bl" || info.corner === "br";

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = right ? "right" : "left";
  // a dark, soft shadow (legibility on light pictures) — not a glow
  ctx.shadowColor = dark ? "rgba(255, 255, 255, 0.45)" : "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 14 * u;
  ctx.shadowOffsetY = 2 * u;
  const x = right ? W - marginX : marginX;
  let y = bottom ? H - marginY - blockH : marginY;
  lines.forEach((text, i) => {
    const size = sizes[i];
    y += size * lead;
    ctx.font = `italic ${i === 0 ? 700 : 400} ${size}px ${INFO_FONT}`;
    ctx.fillStyle = dark
      ? (i === 0 ? "rgba(30, 26, 40, 0.9)" : "rgba(40, 36, 52, 0.78)")
      : (i === 0 ? "rgba(240, 236, 246, 0.86)" : "rgba(232, 228, 240, 0.72)");
    ctx.fillText(text, x, y - size * 0.18);
  });
  ctx.restore();
}
