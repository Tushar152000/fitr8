import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sitemap-entries", () => ({
  sitemapEntries: async () => [
    { url: "https://www.fitr8.com/", changeFrequency: "weekly", priority: 1 },
    {
      url: "https://www.fitr8.com/blog/a&b",
      lastModified: "2026-11-30T10:00:00.000Z",
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ],
}));

describe("/sitemap.xml", () => {
  it("is a standard sitemap with the FITR8 stylesheet attached for browsers", async () => {
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(
      "<url><loc>https://www.fitr8.com/</loc><changefreq>weekly</changefreq><priority>1</priority></url>",
    );
    expect(xml).toContain("<loc>https://www.fitr8.com/blog/a&amp;b</loc>");
    expect(xml).toContain("<lastmod>2026-11-30T10:00:00.000Z</lastmod>");
  });
});
