import localFont from "next/font/local";

// Font of the FITR8 marketing site, loaded only by its layouts so the app (Bricolage + Figtree,
// docs/DESIGN.md) doesn't download it: Plus Jakarta Sans (docs/WEBSITE.md). Inter, Playfair and
// Roboto were removed 2026-12-03: nothing used them, yet every page preloaded them (~109 KB).
// Files live in src/fonts (Fontsource, OFL; see LICENSES.txt): builds never fetch from Google.
// Variable font: every weight from 200 to 800 in one file.
const jakarta = localFont({
  src: "../fonts/plus-jakarta-sans-latin-wght-normal.woff2",
  variable: "--font-jakarta-var",
  weight: "200 800",
  display: "swap",
});

/** Landing page root; pair with the `font-jakarta` utility. */
export const marketingFontVars = jakarta.variable;
