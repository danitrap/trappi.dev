import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const distDir = resolve(import.meta.dirname, "..", "dist");

function readDist(relativePath) {
  const fullPath = resolve(distDir, relativePath);
  assert.ok(existsSync(fullPath), `Expected built artifact: dist/${relativePath}`);
  return readFileSync(fullPath, "utf8");
}

describe("dist build output", () => {
  it("generates core static pages, redirects, and native migrated posts", () => {
    const requiredPaths = [
      "index.html",
      "about/index.html",
      "projects/index.html",
      "privacy-policy/index.html",
      "404.html",
      "_redirects",
      "post/from-fp-ts-to-effect/index.html",
      "post/fp-ts-option/index.html",
      "post/fp-ts-either/index.html",
    ];
    for (const rel of requiredPaths) {
      const content = readDist(rel);
      assert.ok(content.trim().length > 0, `dist/${rel} should not be empty`);
    }

    for (const slug of ["fp-ts-option", "fp-ts-either"]) {
      const html = readDist(`post/${slug}/index.html`);
      assert.match(html, /<article\b/);
      assert.doesNotMatch(html, /notion\.so|notion\.site/i);
    }

    const projectsHtml = readDist("projects/index.html");
    assert.match(projectsHtml, /satispay-ynab-import/);
    assert.doesNotMatch(projectsHtml, /calciando\.app/i);
  });

  it("generates valid RSS feed and sitemap XML", () => {
    const rss = readDist("rss.xml");
    assert.match(rss, /<rss\b[^>]*version="2\.0"/);
    assert.match(rss, /<channel>[\s\S]*<\/channel>/);
    assert.match(rss, /https:\/\/trappi\.dev\/post\/from-fp-ts-to-effect\//);
    const itemCount = (rss.match(/<item>/g) ?? []).length;
    assert.ok(itemCount >= 5, `Expected at least 5 RSS items, got ${itemCount}`);

    const sitemapIndex = readDist("sitemap-index.xml");
    assert.match(sitemapIndex, /https:\/\/trappi\.dev\/sitemap-0\.xml/);

    const sitemap = readDist("sitemap-0.xml");
    assert.match(sitemap, /<loc>https:\/\/trappi\.dev\/<\/loc>/);
    assert.match(sitemap, /<loc>https:\/\/trappi\.dev\/projects\/<\/loc>/);
  });
});
