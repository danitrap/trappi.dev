import { getCollection, type CollectionEntry } from "astro:content";
import {
  collectTagSummaries,
  filterInternalPosts,
  filterPostsByTag,
  getAdjacentInternalPosts,
  parsePublishedPosts,
  type AdjacentPosts,
  type ExternalPost,
  type InternalPost,
  type PublishedPost,
  type TagSummary,
} from "./post-model.ts";
import type { PostSlug, TagSlug } from "./format.ts";

export type BlogEntry = CollectionEntry<"posts">;
export type BlogPost = PublishedPost<BlogEntry>;
export type BlogInternalPost = InternalPost<BlogEntry>;
export type BlogExternalPost = ExternalPost<BlogEntry>;

export async function getPublishedPosts(): Promise<readonly BlogPost[]> {
  const entries = await getCollection("posts");
  return parsePublishedPosts(
    entries.map((entry) => ({
      id: entry.id,
      body: entry.body ?? "",
      data: entry.data,
      entry,
    }))
  );
}

export async function getInternalPosts(): Promise<readonly BlogInternalPost[]> {
  const posts = await getPublishedPosts();
  return filterInternalPosts(posts);
}

export function getAllTags(posts: readonly BlogPost[]): readonly TagSummary[] {
  return collectTagSummaries(posts);
}

export function getPostsForTag(
  posts: readonly BlogPost[],
  tagSlug: TagSlug
): readonly BlogPost[] {
  return filterPostsByTag(posts, tagSlug);
}

export function getAdjacentPosts(
  internalPosts: readonly BlogInternalPost[],
  currentSlug: PostSlug
): AdjacentPosts<BlogEntry> {
  return getAdjacentInternalPosts(internalPosts, currentSlug);
}
