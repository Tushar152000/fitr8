import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@/components/analytics";
import { OG_DEFAULTS, OG_IMAGE } from "@/lib/seo";
import { SITE_URL } from "@/lib/site-url";
import "./globals.css";

// Fonts are files in the repo (src/fonts, Fontsource, OFL): builds never download from Google, which
// failed CI on flaky networks. Variable fonts: one file covers every weight in the range.
// The app's fonts (docs/DESIGN.md) are defined here so every route has the CSS variables, but not
// preloaded (2026-12-04): the marketing site (most visits) uses Plus Jakarta Sans and never needs
// them up front; app screens fetch them as soon as their CSS asks (display: swap).
const bricolage = localFont({
  src: "../fonts/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
  preload: false,
});
const figtree = localFont({
  src: "../fonts/figtree-latin-wght-normal.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
  preload: false,
});

const TITLE = "FITR8 | AI fitness coach";
const DESCRIPTION =
  "Snap your meals, hit your goal. Calorie tracking and adaptive workouts for Indian food.";

/** Defaults for every page: absolute URLs from SITE_URL, and a social card with the brand image. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: DESCRIPTION },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE.url],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The app's light ground; the marketing layout sets black for the dark site.
  themeColor: "#f6f6f8",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // suppressHydrationWarning here and on forms/inputs: Chrome for iOS injects __gcr* attributes
  // (autofill ids) before React hydrates, and extensions such as Grammarly add data-gr-* to <body>.
  // It only silences attribute mismatches on that element, not its children.
  return (
    <html
      suppressHydrationWarning
      lang="en"
      className={`${bricolage.variable} ${figtree.variable}`}
    >
      <body suppressHydrationWarning className="antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
