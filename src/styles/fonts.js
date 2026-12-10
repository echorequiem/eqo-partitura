// Embedded UI fonts (bundled by Vite into dist/assets; no network access needed).
//  - Manrope (variable, SIL OFL 1.1): Latin incl. Turkish, Cyrillic, Greek, Vietnamese
//  - Noto Sans JP / SC (variable, SIL OFL 1.1): Japanese / Simplified Chinese, split into
//    unicode-range chunks so only the glyphs actually shown are loaded.
import "@fontsource-variable/inter"; // 1.1.3 editor: text and numbers (open zero, equal-width digits)
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-jp";
import "@fontsource-variable/noto-sans-sc";
// title cards (intro / outro): elegant serif and display faces, also SIL OFL 1.1
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/cormorant-garamond/wght-italic.css";
import "@fontsource-variable/playfair-display";
