// electron/ipc-update.js — "is there a newer version?" (GitHub Releases of the project).
// CRITICAL (privacy / security): one anonymous GET to the public GitHub API from the main process; nothing about
// the user or their files is sent. The renderer gets plain data back, and the only page it can open is a release
// page of this project (checked here, opened in the system browser).
import { app, net, shell } from "electron";
import { handle, assertString } from "./ipc-common.js";

const REPO = "echorequiem/eqo-partitura";
const API = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
const RELEASES = `https://github.com/${REPO}/releases`;

/** "v1.2.0" / "1.2.0-beta.1" -> [1, 2, 0, pre] (pre: -1 for a pre-release, 0 otherwise); null if not a version. */
export function parseVersion(s) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/.exec(String(s || "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? -1 : 0] : null;
}

export function compareVersions(a, b) {
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

const isReleasePage = (url) => typeof url === "string" && (url === RELEASES || url.startsWith(RELEASES + "/"));

export function registerUpdateIpc({ isAppUrl }) {
  // -> { current, newer: [{ version, name, url, date }] (newest first), latestUrl } or { error }
  handle("update:check", isAppUrl, async () => {
    const current = app.getVersion();
    const cur = parseVersion(current);
    try {
      const res = await net.fetch(API, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "Eqo-Partitura-update-check" },
        cache: "no-store"
      });
      if (!res.ok) return { current, error: `HTTP ${res.status}` };
      const list = await res.json();
      if (!Array.isArray(list)) return { current, error: "bad response" };
      const newer = [];
      for (const r of list) {
        if (!r || r.draft || r.prerelease) continue;
        const v = parseVersion(r.tag_name);
        if (!v || !cur || compareVersions(v, cur) <= 0) continue;
        const url = isReleasePage(r.html_url) ? r.html_url : RELEASES;
        newer.push({
          version: `${v[0]}.${v[1]}.${v[2]}`,
          name: String(r.name || r.tag_name).slice(0, 120),
          url,
          date: typeof r.published_at === "string" ? r.published_at.slice(0, 10) : ""
        });
      }
      newer.sort((a, b) => compareVersions(parseVersion(b.version), parseVersion(a.version)));
      return { current, newer, latestUrl: newer.length ? newer[0].url : RELEASES };
    } catch (err) {
      return { current, error: String((err && err.message) || err).slice(0, 200) };
    }
  });

  // opens a release page of this project in the system browser (nothing else)
  handle("update:open", isAppUrl, async (_event, url) => {
    assertString(url, "url", 300);
    if (!isReleasePage(url)) return false;
    await shell.openExternal(url);
    return true;
  });
}
