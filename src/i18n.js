// i18n.js — Eqo Partitura çeviri sözlüğü (37 dil). Her dil kendi dosyasında: src/locales/<kod>.js
// Kural: her dilde AYNI anahtarlar bulunmalıdır. Yer tutucular {ad} biçimindedir.
import tr from "./locales/tr.js";
import en from "./locales/en.js";
import de from "./locales/de.js";
import fr from "./locales/fr.js";
import es from "./locales/es.js";
import it from "./locales/it.js";
import pt from "./locales/pt.js";
import nl from "./locales/nl.js";
import pl from "./locales/pl.js";
import cs from "./locales/cs.js";
import sk from "./locales/sk.js";
import sl from "./locales/sl.js";
import hr from "./locales/hr.js";
import hu from "./locales/hu.js";
import ro from "./locales/ro.js";
import sv from "./locales/sv.js";
import nb from "./locales/nb.js";
import da from "./locales/da.js";
import fi from "./locales/fi.js";
import lt from "./locales/lt.js";
import lv from "./locales/lv.js";
import el from "./locales/el.js";
import ru from "./locales/ru.js";
import uk from "./locales/uk.js";
import bg from "./locales/bg.js";
import ar from "./locales/ar.js";
import he from "./locales/he.js";
import fa from "./locales/fa.js";
import hi from "./locales/hi.js";
import th from "./locales/th.js";
import vi from "./locales/vi.js";
import id from "./locales/id.js";
import ms from "./locales/ms.js";
import ja from "./locales/ja.js";
import ko from "./locales/ko.js";
import zh from "./locales/zh.js";
import zhTW from "./locales/zh-TW.js";

/** Menüdeki sıra; her dil kendi adıyla. */
export const LANGUAGE_NAMES = {
  tr: "Türkçe", en: "English", de: "Deutsch", fr: "Français", es: "Español", it: "Italiano", pt: "Português",
  nl: "Nederlands", pl: "Polski", cs: "Čeština", sk: "Slovenčina", sl: "Slovenščina", hr: "Hrvatski", hu: "Magyar", ro: "Română", sv: "Svenska", nb: "Norsk",
  da: "Dansk", fi: "Suomi", lt: "Lietuvių", lv: "Latviešu", el: "Ελληνικά", ru: "Русский", uk: "Українська", bg: "Български", ar: "العربية", he: "עברית",
  fa: "فارسی", hi: "हिन्दी", th: "ไทย", vi: "Tiếng Việt", id: "Bahasa Indonesia", ms: "Bahasa Melayu",
  ja: "日本語", ko: "한국어", zh: "简体中文", "zh-TW": "繁體中文"
};
export const LANGUAGES = Object.keys(LANGUAGE_NAMES);
/** Sağdan sola yazılan diller. */
export const RTL_LANGUAGES = new Set(["ar", "he", "fa"]);

export const translations = {
  tr, en, de, fr, es, it, pt, nl, pl, cs, sk, sl, hr, hu, ro, sv, nb, da, fi, lt, lv, el, ru, uk, bg, ar, he, fa, hi, th, vi, id, ms, ja, ko, zh,
  "zh-TW": zhTW
};

/** Bir anahtarı çevirir; eksikse sırasıyla İngilizce → Türkçe → anahtarın kendisi. {ad} yer tutucuları doldurulur. */
export function translate(lang, key, vars) {
  const dict = translations[lang] || translations.en;
  let s = dict[key];
  if (s === undefined) s = translations.en[key];
  if (s === undefined) s = translations.tr[key];
  if (s === undefined) return key;
  // right-to-left text: keep file extensions (.mp3, .musicxml…) in one piece, left to right
  if (RTL_LANGUAGES.has(lang)) s = s.replace(/\.[a-z][a-z0-9]{1,7}\b/gi, (m) => "\u2066" + m + "\u2069");
  if (vars) {
    s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  }
  return s;
}

/** data-i18n / data-i18n-html / data-i18n-title işaretli tüm elemanları çevirir. */
export function applyStaticTranslations(lang, root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = translate(lang, el.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-html]").forEach((el) => {
    el.innerHTML = translate(lang, el.dataset.i18nHtml);
  });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = translate(lang, el.dataset.i18nTitle);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = translate(lang, el.dataset.i18nPlaceholder);
  });
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL_LANGUAGES.has(lang) ? "rtl" : "ltr";
}
