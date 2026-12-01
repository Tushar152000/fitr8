<?xml version="1.0" encoding="UTF-8"?>
<!--
  Presentation for /sitemap.xml in a browser (FITR8 colours). Search engines don't apply it: they
  read the sitemap XML as is, so this changes nothing for SEO.
-->
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:s="http://www.sitemaps.org/schemas/sitemap/0.9">
  <xsl:output method="html" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <meta name="robots" content="noindex"/>
        <title>Sitemap · FITR8</title>
        <style>
          :root { color-scheme: dark; }
          * { box-sizing: border-box; }
          body { margin: 0; background: #0c0c0c; color: #f4f3f9;
            font: 15px/1.5 Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
          header { background: linear-gradient(135deg, #0c0c0c 0%, #273000 55%, #536600 100%);
            padding: 48px 16px 40px; }
          .wrap { max-width: 960px; margin: 0 auto; }
          .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #fff; }
          .brand span { color: #c2e04a; }
          h1 { margin: 18px 0 6px; font-size: 34px; font-weight: 600; letter-spacing: -0.03em; }
          header p { margin: 0; color: rgba(255,255,255,0.65); }
          .count { display: inline-block; margin-top: 16px; padding: 4px 12px; border-radius: 999px;
            background: rgba(194,224,74,0.14); color: #c2e04a; font-size: 13px; font-weight: 600; }
          main { padding: 24px 16px 64px; }
          table { width: 100%; border-collapse: collapse; background: #161616; border-radius: 20px;
            overflow: hidden; border: 1px solid rgba(255,255,255,0.08); }
          th { text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em;
            color: rgba(255,255,255,0.5); font-weight: 600; padding: 14px 16px;
            border-bottom: 1px solid rgba(255,255,255,0.08); }
          td { padding: 12px 16px; border-bottom: 1px solid rgba(255,255,255,0.06); vertical-align: top; }
          tr:last-child td { border-bottom: 0; }
          tr:hover td { background: rgba(194,224,74,0.05); }
          a { color: #c2e04a; text-decoration: none; word-break: break-all; }
          a:hover { text-decoration: underline; }
          .meta { color: rgba(255,255,255,0.55); white-space: nowrap; font-variant-numeric: tabular-nums; }
          @media (max-width: 640px) { .hide-sm { display: none; } h1 { font-size: 28px; } }
          footer { margin-top: 24px; color: rgba(255,255,255,0.45); font-size: 13px; }
        </style>
      </head>
      <body>
        <header>
          <div class="wrap">
            <div class="brand">FIT<span>R8</span></div>
            <h1>Sitemap</h1>
            <p>Every public page on fitr8.com, for search engines and curious people.</p>
            <div class="count"><xsl:value-of select="count(s:urlset/s:url)"/> pages</div>
          </div>
        </header>
        <main>
          <div class="wrap">
            <table>
              <thead>
                <tr>
                  <th>Page</th>
                  <th class="hide-sm">Updated</th>
                  <th class="hide-sm">Changes</th>
                  <th>Priority</th>
                </tr>
              </thead>
              <tbody>
                <xsl:for-each select="s:urlset/s:url">
                  <tr>
                    <td><a href="{s:loc}"><xsl:value-of select="s:loc"/></a></td>
                    <td class="meta hide-sm"><xsl:value-of select="substring(s:lastmod, 1, 10)"/></td>
                    <td class="meta hide-sm"><xsl:value-of select="s:changefreq"/></td>
                    <td class="meta"><xsl:value-of select="s:priority"/></td>
                  </tr>
                </xsl:for-each>
              </tbody>
            </table>
            <footer>FITR8 · <a href="/">Back to fitr8.com</a></footer>
          </div>
        </main>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
