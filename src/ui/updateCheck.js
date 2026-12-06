// updateCheck.js — tells the user when a newer Eqo Partitura is out (GitHub Releases, via the main process).
// Checks once a day at most, a few seconds after start; "Skip this version" silences that version only.
// Clicking the version label checks right away and also says when everything is up to date.
import { showDialog } from "./dialogs.js";

const KEY_AT = "eqo.updateCheckedAt";
const KEY_SKIP = "eqo.updateSkip";
const DAY = 24 * 60 * 60 * 1000;

const api = () => (window.echo && window.echo.update) || null;
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } }
};

async function showNewer(res, tr) {
  const latest = res.newer[0];
  const lines = [tr("updBody", { latest: latest.version, current: res.current })];
  if (res.newer.length > 1 || latest.date) {
    lines.push("", tr("updBehind"));
    for (const v of res.newer.slice(0, 8)) lines.push(`•  ${v.version}${v.date ? "  ·  " + v.date : ""}`);
    if (res.newer.length > 8) lines.push("…");
  }
  const choice = await showDialog({
    title: tr("updTitle"),
    message: lines.join("\n"),
    buttons: [
      { label: tr("updSkip"), value: "skip", kind: "secondary" },
      { label: tr("updLater"), value: "later", kind: "secondary" },
      { label: tr("updOpen"), value: "open", kind: "primary" }
    ],
    cancelValue: "later"
  });
  if (choice === "skip") store.set(KEY_SKIP, latest.version);
  if (choice === "open") api().open(latest.url).catch(() => {});
}

/** @param manual  true: the user asked (always shows a result) */
export async function checkForUpdates(tr, { manual = false } = {}) {
  const u = api();
  if (!u) return;
  if (!manual) {
    const at = Number(store.get(KEY_AT)) || 0;
    if (Date.now() - at < DAY) return;
  }
  let res = null;
  try { res = await u.check(); } catch (_) { res = null; }
  if (!res || res.error) {
    if (manual) showDialog({ title: tr("updTitle"), message: tr("updFailed"), buttons: [{ label: tr("dialogOk"), value: true, kind: "primary" }] });
    return;
  }
  store.set(KEY_AT, String(Date.now()));
  if (!res.newer || !res.newer.length) {
    if (manual) showDialog({ title: tr("updTitle"), message: tr("updNone", { current: res.current }), buttons: [{ label: tr("dialogOk"), value: true, kind: "primary" }] });
    return;
  }
  if (!manual && store.get(KEY_SKIP) === res.newer[0].version) return;
  await showNewer(res, tr);
}
