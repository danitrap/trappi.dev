import {
  estimateReadingTimeMinutes,
  extractHostname,
  toPostSlug,
  toTagSlug,
  type PostSlug,
  type TagSlug,
} from "./format.ts";

export type PostLang = "en" | "it";

export interface TagInfo {
  readonly slug: TagSlug;
  readonly label: string;
}

export interface TagSummary extends TagInfo {
  readonly count: number;
}

export interface RawPostInput<TEntry> {
  readonly id: string;
  readonly body: string;
  readonly data: {
    readonly title: string;
    readonly excerpt: string;
    readonly date: Date;
    readonly updatedDate?: Date;
    readonly tags: readonly string[];
    readonly lang: PostLang;
    readonly draft: boolean;
    readonly externalLink?: string;
    readonly slug?: string;
  };
  readonly entry: TEntry;
}

interface PostBase<TEntry> {
  readonly id: string;
  readonly slug: PostSlug;
  readonly title: string;
  readonly excerpt: string;
  readonly date: Date;
  readonly updatedDate?: Date;
  readonly tags: readonly TagInfo[];
  readonly lang: PostLang;
  readonly entry: TEntry;
}

export interface InternalPost<TEntry = unknown> extends PostBase<TEntry> {
  readonly kind: "internal";
  readonly href: `/post/${string}/`;
  readonly readingTimeMinutes: number;
}

export interface ExternalPost<TEntry = unknown> extends PostBase<TEntry> {
  readonly kind: "external";
  readonly href: string;
  readonly externalHost: string;
}

export type PublishedPost<TEntry = unknown> = InternalPost<TEntry> | ExternalPost<TEntry>;

export interface AdjacentPosts<TEntry = unknown> {
  readonly newer?: InternalPost<TEntry>;
  readonly older?: InternalPost<TEntry>;
}

const IGNORED_TAGS = new Set(["post"]);

export function normalizePostTags(rawTags: readonly string[]): readonly TagInfo[] {
  const seen = new Set<TagSlug>();
  const normalized: TagInfo[] = [];

  for (const rawTag of rawTags) {
    const slug = toTagSlug(rawTag);
    if (!slug || IGNORED_TAGS.has(slug) || seen.has(slug)) {
      continue;
    }
    seen.add(slug);
    normalized.push({ slug, label: slug });
  }

  return normalized;
}

export function isInternalPost<TEntry>(
  post: PublishedPost<TEntry>
): post is InternalPost<TEntry> {
  return post.kind === "internal";
}

export function parsePublishedPosts<TEntry>(
  entries: readonly RawPostInput<TEntry>[]
): readonly PublishedPost<TEntry>[] {
  const seenSlugs = new Set<PostSlug>();
  const published: PublishedPost<TEntry>[] = [];

  for (const item of entries) {
    if (item.data.draft) {
      continue;
    }

    const slug = toPostSlug(item.data.slug ?? item.id);
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate post slug detected: "${slug}"`);
    }
    seenSlugs.add(slug);

    const base: PostBase<TEntry> = {
      id: item.id,
      slug,
      title: item.data.title,
      excerpt: item.data.excerpt,
      date: item.data.date,
      updatedDate: item.data.updatedDate,
      tags: normalizePostTags(item.data.tags),
      lang: item.data.lang,
      entry: item.entry,
    };

    if (item.data.externalLink) {
      published.push({
        ...base,
        kind: "external",
        href: item.data.externalLink,
        externalHost: extractHostname(item.data.externalLink),
      });
    } else {
      published.push({
        ...base,
        kind: "internal",
        href: `/post/${slug}/`,
        readingTimeMinutes: estimateReadingTimeMinutes(item.body),
      });
    }
  }

  return published.sort((a, b) => {
    const timeDiff = b.date.getTime() - a.date.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.slug.localeCompare(b.slug);
  });
}

export function filterInternalPosts<TEntry>(
  posts: readonly PublishedPost<TEntry>[]
): readonly InternalPost<TEntry>[] {
  return posts.filter(isInternalPost);
}

export function collectTagSummaries<TEntry>(
  posts: readonly PublishedPost<TEntry>[]
): readonly TagSummary[] {
  const counts = new Map<TagSlug, TagSummary>();

  for (const post of posts) {
    for (const tag of post.tags) {
      const existing = counts.get(tag.slug);
      counts.set(tag.slug, {
        slug: tag.slug,
        label: tag.label,
        count: (existing?.count ?? 0) + 1,
      });
    }
  }

  return [...counts.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.slug.localeCompare(b.slug);
  });
}

export function filterPostsByTag<TEntry>(
  posts: readonly PublishedPost<TEntry>[],
  tagSlug: TagSlug
): readonly PublishedPost<TEntry>[] {
  return posts.filter((post) => post.tags.some((tag) => tag.slug === tagSlug));
}

export function getAdjacentInternalPosts<TEntry>(
  internalPostsDescending: readonly InternalPost<TEntry>[],
  currentSlug: PostSlug
): AdjacentPosts<TEntry> {
  const index = internalPostsDescending.findIndex((post) => post.slug === currentSlug);
  if (index === -1) {
    return {};
  }

  return {
    newer: index > 0 ? internalPostsDescending[index - 1] : undefined,
    older:
      index + 1 < internalPostsDescending.length
        ? internalPostsDescending[index + 1]
        : undefined,
  };
}
