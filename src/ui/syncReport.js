// syncReport.js — the "recording check" window: where the notes and the music track drift apart, and why.
// Shows the drift along the piece as a small chart, one line per place with its cause, and lets the user make the
// notes follow the recording (or just close). All text goes in with textContent: no HTML injection.

const SVG_NS = "http://www.w3.org/2000/svg";
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
let numLang = "en"; // numbers in the user's language (3,29 in Turkish)
const fmt = (v, d = 2) => {
  try { return Number(v).toLocaleString(numLang, { minimumFractionDigits: d, maximumFractionDigits: d }); } catch (_) { return Number(v).toFixed(d); }
};
const signed = (v) => (v >= 0 ? "+" : "−") + fmt(Math.abs(v)) + " s";

/** One finding -> { text, why } in the user's language. */
export function describeFinding(f, tr, { fermataStretch = 2, lang } = {}) {
  if (lang) numLang = lang;
  const bars = f.bar === f.barEnd ? tr("syncBar", { a: f.bar }) : tr("syncBars", { a: f.bar, b: f.barEnd });
  const rec = String(Math.round(f.recBpm));
  const app = String(Math.round(f.appBpm));
  switch (f.kind) {
    case "fermata":
      return { text: tr("syncFermata", { bars, rec: fmt(f.holdRec), app: fmt(f.holdApp) }), why: tr("syncFermataWhy", { x: fmt(fermataStretch) }) };
    case "ramp":
      return { text: tr(f.rampTo > 1 ? "syncRampFast" : "syncRampSlow", { bars, rec, app }), why: tr("syncRampWhy") };
    case "tempoMark":
      return { text: tr("syncMark", { bars, rec, app }), why: tr("syncMarkWhy") };
    default:
      return { text: tr("syncTempo", { bars, rec, app }), why: tr("syncTempoWhy") };
  }
}

/** Does the report show anything worth fixing? */
export function formatSeconds(v, lang) {
  if (lang) numLang = lang;
  return fmt(v);
}

export function reportHasDrift(r) {
  return !!(r && r.ok && (Math.abs(r.worst) > 0.12 || Math.abs(r.offsetError) > 0.08 || r.findings.length));
}

function driftChart(report, total, formatClock, tr) {
  const W = 560, H = 150, PL = 44, PR = 10, PT = 12, PB = 22;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "sync-chart");
  svg.setAttribute("role", "img");
  const pts = report.curve;
  const span = Math.max(0.1, ...pts.map((p) => Math.abs(p.d)));
  const lim = span <= 0.1 ? 0.1 : span <= 0.25 ? 0.25 : span <= 0.5 ? 0.5 : Math.ceil(span);
  const x = (t) => PL + (Math.max(0, Math.min(total, t)) / Math.max(total, 1e-6)) * (W - PL - PR);
  const y = (d) => PT + ((lim - Math.max(-lim, Math.min(lim, d))) / (2 * lim)) * (H - PT - PB);
  const add = (tag, attrs, text) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    svg.appendChild(n);
    return n;
  };
  // places with a finding
  for (const f of report.findings) {
    const x0 = x(f.at), x1 = Math.max(x0 + 3, x(f.at + Math.max(f.appD, 0.3)));
    add("rect", { x: x0, y: PT, width: x1 - x0, height: H - PT - PB, class: "sync-band" });
  }
  // axes: 0, ±limit
  for (const v of [lim, 0, -lim]) {
    add("line", { x1: PL, x2: W - PR, y1: y(v), y2: y(v), class: v === 0 ? "sync-zero" : "sync-grid" });
    add("text", { x: PL - 6, y: y(v) + 4, class: "sync-tick", "text-anchor": "end" }, (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), lim < 1 ? 2 : 0) + "s");
  }
  add("text", { x: PL, y: H - 6, class: "sync-tick" }, formatClock(0));
  add("text", { x: W - PR, y: H - 6, class: "sync-tick", "text-anchor": "end" }, formatClock(total));
  add("text", { x: PL + 4, y: PT + 10, class: "sync-tick sync-dim" }, tr("syncChartUp"));
  add("text", { x: PL + 4, y: H - PB - 4, class: "sync-tick sync-dim" }, tr("syncChartDown"));
  if (pts.length > 1) {
    const step = Math.max(1, Math.floor(pts.length / 600));
    let d = "";
    for (let i = 0; i < pts.length; i += step) d += (d ? "L" : "M") + x(pts[i].t).toFixed(1) + " " + y(pts[i].d).toFixed(1);
    add("path", { d: d + `L${x(pts[pts.length - 1].t).toFixed(1)} ${y(0)}L${x(pts[0].t).toFixed(1)} ${y(0)}Z`, class: "sync-area" });
    add("path", { d, class: "sync-line" });
  }
  return svg;
}

/**
 * @returns {Promise<"fix"|"close">}
 */
export function openSyncReport({ report, tr, total, formatClock, fermataStretch, synced, onSeek, lang }) {
  if (lang) numLang = lang;
  return new Promise((resolve) => {
    const overlay = el("div", "modal-overlay sync-report");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    const card = el("div", "modal-card d-glass wide sync-card");
    card.appendChild(el("div", "modal-header", tr("syncTitle")));
    const body = el("div", "modal-body");
    card.appendChild(body);
    const footer = el("div", "modal-footer");
    card.appendChild(footer);

    let canFix = false;
    if (!report || !report.ok) {
      body.appendChild(el("p", "sync-summary", tr("syncFailed")));
    } else {
      const drift = reportHasDrift(report);
      canFix = drift && !synced;
      body.appendChild(el("p", "sync-summary" + (drift ? " is-drift" : " is-ok"), drift
        ? tr("syncDrift", { s: fmt(Math.abs(report.worst)), time: formatClock(report.worstAt) })
        : tr("syncAgree", { ms: String(Math.round(Math.abs(report.worst) * 1000)) })));
      if (report.confidence < 0.6) body.appendChild(el("p", "sync-warn", tr("syncLowConf", { p: String(Math.round(report.confidence * 100)) })));
      body.appendChild(driftChart(report, total, formatClock, tr));

      const items = [];
      if (Math.abs(report.offsetError) > 0.08) {
        items.push({
          text: tr(report.offsetError > 0 ? "syncOffsetLate" : "syncOffsetEarly", { s: fmt(Math.abs(report.offsetError)), off: fmt(report.suggestedOffset) }),
          why: tr("syncOffsetWhy"), delta: report.offsetError, at: 0
        });
      }
      for (const f of report.findings) items.push({ ...describeFinding(f, tr, { fermataStretch }), delta: f.delta, at: f.at });
      if (items.length) {
        body.appendChild(el("div", "sync-sub", tr("syncWhere")));
        const list = el("div", "sync-list");
        for (const it of items) {
          const row = el("div", "sync-item");
          const main = el("div", "sync-item-main");
          main.appendChild(el("div", "sync-item-text", it.text));
          main.appendChild(el("div", "sync-item-why", it.why));
          row.appendChild(el("span", "d-chip d-mono sync-delta", signed(it.delta)));
          row.appendChild(main);
          const go = el("button", "d-btn is-sm is-ghost sync-go", tr("syncJump"));
          go.type = "button";
          go.addEventListener("click", () => { close("close"); if (onSeek) onSeek(Math.max(0, it.at - 1)); });
          row.appendChild(go);
          list.appendChild(row);
        }
        body.appendChild(list);
      }
      if (canFix) body.appendChild(el("p", "sync-hint", tr("syncFixHint")));
    }

    const closeBtn = el("button", canFix ? "d-btn is-ghost" : "d-btn is-primary", tr(canFix ? "close" : "dialogOk"));
    closeBtn.type = "button";
    closeBtn.addEventListener("click", () => close("close"));
    footer.appendChild(closeBtn);
    let fixBtn = null;
    if (canFix) {
      fixBtn = el("button", "d-btn is-primary", tr("syncFix"));
      fixBtn.type = "button";
      fixBtn.addEventListener("click", () => close("fix"));
      footer.appendChild(fixBtn);
    }
    overlay.appendChild(card);

    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close("close"); } };
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close("close"); });
    document.addEventListener("keydown", onKey, true);
    let closed = false;
    function close(v) {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(v);
    }
    document.body.appendChild(overlay);
    (fixBtn || closeBtn).focus();
  });
}
