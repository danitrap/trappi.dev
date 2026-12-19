import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, it } from "node:test";

const rootDir = resolve(import.meta.dirname, "..");
const distDir = resolve(rootDir, "dist");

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

  it("compiles temporary .mdx post with inline .astro component into isolated build output", () => {
    const tmpOut = mkdtempSync(resolve(tmpdir(), "trappi-mdx-test-"));
    const tempComponent = resolve(
      rootDir,
      "src/components/__mdx-test-callout.astro",
    );
    const tempPost = resolve(
      rootDir,
      "src/content/posts/mdx-smoke-fixture.mdx",
    );

    try {
      writeFileSync(
        tempComponent,
        `---
interface Props {
  label: string;
}
const { label } = Astro.props;
---
<div class="mdx-test-callout" data-mdx-callout={label}>
  <span>{label}</span>
  <button type="button" data-mdx-ping>Ping</button>
</div>
<script>
  document.querySelectorAll("[data-mdx-ping]").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.setAttribute("data-clicked", "true");
    });
  });
</script>
`,
        "utf8",
      );

      writeFileSync(
        tempPost,
        `---
title: "Temporary MDX Verification Post"
excerpt: "Verifies MDX + inline Astro component rendering."
date: 2026-12-19
tags:
  - astro
lang: en
draft: false
---
import MdxTestCallout from "@components/__mdx-test-callout.astro";

## Inline Component

<MdxTestCallout label="Hello from Astro MDX" />

\`\`\`ts
const ok: boolean = true;
\`\`\`
`,
        "utf8",
      );

      execFileSync(
        "npx",
        ["astro", "build", "--outDir", tmpOut],
        { cwd: rootDir, stdio: "pipe" },
      );

      const postHtmlPath = resolve(tmpOut, "post/mdx-smoke-fixture/index.html");
      assert.ok(
        existsSync(postHtmlPath),
        "Expected MDX post to build at post/mdx-smoke-fixture/index.html",
      );
      const postHtml = readFileSync(postHtmlPath, "utf8");
      assert.match(postHtml, /data-mdx-callout="Hello from Astro MDX"/);
      assert.match(postHtml, /Hello from Astro MDX/);
      assert.match(postHtml, /astro-code/);
      assert.match(postHtml, /1 min read/);

      const rss = readFileSync(resolve(tmpOut, "rss.xml"), "utf8");
      assert.match(rss, /https:\/\/trappi\.dev\/post\/mdx-smoke-fixture\//);

      const sitemap = readFileSync(resolve(tmpOut, "sitemap-0.xml"), "utf8");
      assert.match(sitemap, /<loc>https:\/\/trappi\.dev\/post\/mdx-smoke-fixture\/<\/loc>/);
    } finally {
      rmSync(tempPost, { force: true });
      rmSync(tempComponent, { force: true });
      rmSync(tmpOut, { recursive: true, force: true });
    }
  });
});
