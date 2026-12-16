import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { getPublishedPosts } from "../lib/posts.ts";
import { SITE } from "../lib/site.ts";

export async function GET(context: APIContext): Promise<Response> {
  const posts = await getPublishedPosts();

  return rss({
    title: SITE.name,
    description: SITE.description,
    site: context.site ?? SITE.url,
    items: posts.map((post) => {
      switch (post.kind) {
        case "internal":
          return {
            title: post.title,
            description: post.excerpt,
            pubDate: post.date,
            link: post.href,
            categories: post.tags.map((tag) => tag.label),
          };
        case "external":
          return {
            title: post.title,
            description: post.excerpt,
            pubDate: post.date,
            link: post.href,
            categories: post.tags.map((tag) => tag.label),
          };
        default: {
          const _exhaustive: never = post;
          return _exhaustive;
        }
      }
    }),
    customData: "<language>en-us</language>",
  });
}
