import { sitemapEntries } from "@/lib/sitemap-entries";

/** Built per request from the API (blog posts); if it's unreachable, the static pages still list. */
export const dynamic = "force-dynamic";

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * /sitemap.xml (2026-12-01, user: show the sitemap in FITR8's colours without hurting SEO). The same
 * standard sitemap XML Next's `sitemap.ts` produced, plus one `<?xml-stylesheet?>` line pointing at
 * /sitemap.xsl: browsers render it as a branded page, search engines ignore the stylesheet and
 * read the XML exactly as before.
 */
export async function GET() {
  const entries = await sitemapEntries();
  const urls = entries
    .map((e) => {
      const lastmod =
        e.lastModified != null
          ? `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>`
          : "";
      const freq = e.changeFrequency ? `<changefreq>${e.changeFrequency}</changefreq>` : "";
      const priority = e.priority != null ? `<priority>${e.priority}</priority>` : "";
      return `<url><loc>${escapeXml(e.url)}</loc>${lastmod}${freq}${priority}</url>`;
    })
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
