import type { Metadata } from "next";

/**
 * Shared social-card defaults (2026-12-04). Next merges `openGraph` / `twitter` shallowly: a page
 * that sets its own `openGraph` replaces the root one entirely, so pages build theirs with
 * `pageMeta` (or spread `OG_DEFAULTS`) to keep the site name and the default image. Relative URLs
 * resolve against `metadataBase` (SITE_URL, root layout).
 */
export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "FITR8: nutrition, workouts and progress together, in one app",
};

export const OG_DEFAULTS = {
  siteName: "FITR8",
  locale: "en_IN",
  type: "website" as const,
  images: [OG_IMAGE],
};

/** Title, description, canonical and matching Open Graph / Twitter tags for a public page. */
export function pageMeta({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  /** Path on this site, e.g. "/about" (canonical and og:url). */
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...OG_DEFAULTS, url: path, title, description },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}
