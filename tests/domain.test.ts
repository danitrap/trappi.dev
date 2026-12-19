import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimateReadingTimeMinutes,
  extractHostname,
  formatIsoDate,
  formatShortDate,
  isSameCalendarDay,
  toPostSlug,
  toTagSlug,
} from "../src/lib/format.ts";
import {
  collectTagSummaries,
  filterInternalPosts,
  filterPostsByTag,
  getAdjacentInternalPosts,
  normalizePostTags,
  parsePublishedPosts,
  type RawPostInput,
} from "../src/lib/post-model.ts";
import { buildToc } from "../src/lib/toc.ts";

describe("format helpers", () => {
  it("normalizes post and tag slugs", () => {
    assert.equal(toPostSlug("from-fp-ts-to-effect.md"), "from-fp-ts-to-effect");
    assert.equal(toPostSlug("interactive-demo.mdx"), "interactive-demo");
    assert.equal(toTagSlug("functional programming"), "functional-programming");
    assert.equal(toTagSlug("   "), undefined);
  });

  it("formats dates deterministically in UTC", () => {
    const date = new Date("2026-12-15T00:00:00.000Z");
    assert.equal(formatIsoDate(date), "2026-12-15");
    assert.equal(formatShortDate(date), "Dec 15, 2026");
    assert.equal(isSameCalendarDay(date, new Date("2026-12-15T23:59:59.000Z")), true);
    assert.equal(isSameCalendarDay(date, new Date("2026-12-16T00:00:00.000Z")), false);
  });

  it("extracts hostnames and estimates reading time", () => {
    assert.equal(extractHostname("https://www.dev.to/danitrap/post"), "dev.to");
    assert.equal(estimateReadingTimeMinutes("short note"), 1);
    assert.equal(estimateReadingTimeMinutes("word ".repeat(450)), 3);
    const mdxWithImports = [
      'import DemoWidget from "@components/DemoWidget.astro";',
      'export const answer = 42;',
      "",
      ...Array.from({ length: 180 }, (_, i) => `<DemoWidget item="${i}" label="ignored-prop" />`),
      "",
      "Just a short paragraph of prose.",
    ].join("\n");
    assert.equal(estimateReadingTimeMinutes(mdxWithImports), 1);
  });
});

describe("post-model domain layer", () => {
  const sampleEntries: RawPostInput<string>[] = [
    {
      id: "draft-post",
      body: "draft body",
      data: {
        title: "Draft",
        excerpt: "Hidden draft",
        date: new Date("2026-12-20T00:00:00.000Z"),
        tags: ["typescript"],
        lang: "en",
        draft: true,
      },
      entry: "draft",
    },
    {
      id: "older-native",
      body: "word ".repeat(300),
      data: {
        title: "Older Native",
        excerpt: "Older excerpt",
        date: new Date("2022-04-03T00:00:00.000Z"),
        tags: ["post", "functional programming", "typescript"],
        lang: "it",
        draft: false,
      },
      entry: "older-native",
    },
    {
      id: "external-post",
      body: "View on dev.to",
      data: {
        title: "External Post",
        excerpt: "External excerpt",
        date: new Date("2020-07-12T00:00:00.000Z"),
        tags: ["vue"],
        lang: "en",
        draft: false,
        externalLink: "https://dev.to/danitrap/example",
      },
      entry: "external-post",
    },
    {
      id: "newest-native",
      body: "word ".repeat(500),
      data: {
        title: "Newest Native",
        excerpt: "Newest excerpt",
        date: new Date("2026-12-15T00:00:00.000Z"),
        tags: ["typescript", "effect"],
        lang: "en",
        draft: false,
      },
      entry: "newest-native",
    },
  ];

  it("filters drafts, sorts descending, normalizes tags, and discriminates internal/external", () => {
    const published = parsePublishedPosts(sampleEntries);
    assert.equal(published.length, 3);
    assert.equal(published[0]?.slug, "newest-native");
    assert.equal(published[0]?.kind, "internal");
    assert.equal(published[1]?.slug, "older-native");
    assert.deepEqual(
      published[1]?.tags.map((t) => t.slug),
      ["functional-programming", "typescript"]
    );
    assert.equal(published[2]?.kind, "external");
    if (published[2]?.kind === "external") {
      assert.equal(published[2].externalHost, "dev.to");
    }
  });

  it("computes tag summaries and adjacent internal navigation", () => {
    const published = parsePublishedPosts(sampleEntries);
    const tags = collectTagSummaries(published);
    assert.equal(tags[0]?.slug, "typescript");
    assert.equal(tags[0]?.count, 2);

    const tsSlug = toTagSlug("typescript");
    assert.ok(tsSlug);
    assert.equal(filterPostsByTag(published, tsSlug).length, 2);

    const internal = filterInternalPosts(published);
    assert.equal(internal.length, 2);
    const navForNewest = getAdjacentInternalPosts(internal, toPostSlug("newest-native"));
    assert.equal(navForNewest.newer, undefined);
    assert.equal(navForNewest.older?.slug, "older-native");
  });

  it("deduplicates and strips ignored tags", () => {
    const normalized = normalizePostTags(["post", "TypeScript", "typescript", "fp-ts"]);
    assert.deepEqual(
      normalized.map((t) => t.slug),
      ["typescript", "fp-ts"]
    );
  });
});

describe("buildToc", () => {
  it("hides TOC when fewer than 3 headings exist", () => {
    const toc = buildToc([
      { depth: 2, slug: "one", text: "One" },
      { depth: 2, slug: "two", text: "Two" },
    ]);
    assert.equal(toc.kind, "hidden");
  });

  it("normalizes relative depth even when headings start at h3", () => {
    const toc = buildToc([
      { depth: 3, slug: "js", text: "JavaScript" },
      { depth: 3, slug: "ts", text: "TypeScript" },
      { depth: 4, slug: "general", text: "General Case" },
      { depth: 3, slug: "conclusion", text: "Conclusion" },
    ]);
    assert.equal(toc.kind, "visible");
    if (toc.kind === "visible") {
      assert.deepEqual(
        toc.items.map((item) => item.level),
        [0, 0, 1, 0]
      );
    }
  });
});
