# trappi.dev

Personal engineering blog by Daniele Trapani, built with [Astro](https://astro.build/) (static output in `dist/`, deployed on Netlify).

## Commands

- `npm run dev` — start local dev server
- `npm run check` — run `astro check` (TypeScript + Content Collections + templates)
- `npm test` — run pure domain unit tests (`node --test`)
- `npm run build` — build static site into `dist/`
- `npm run preview` — preview the built `dist/` site locally
- `npm run verify` — run `check`, `test`, and `build`

## Project Structure

- `src/content/posts/*.md` — Markdown articles validated by the Zod schema in `src/content.config.ts`
- `src/content.config.ts` — Content Collection schema (`posts`)
- `src/lib/` — site config (`site.ts`), formatters (`format.ts`), TOC builder (`toc.ts`), and typed post domain layer (`post-model.ts`, `posts.ts`)
- `src/pages/` — routes (`/`, `/post/[slug]/`, `/tag/[tag]/`, `/projects/`, `/about/`, `/privacy-policy/`, `/rss.xml`, `/404.html`)
- `src/styles/` — design tokens (`tokens.css`), layout (`global.css`), and article prose + Shiki dual-theme styles (`prose.css`)
- `public/_redirects` — Netlify 301 redirects for legacy Eleventy URLs (`/post/...-or-.../`, `/feed/feed.xml`, etc.)

## Writing & Publishing Posts (for Authors / Editore)

Add a Markdown file in `src/content/posts/<slug>.md`. The filename (without `.md`) becomes the default URL slug `/post/<slug>/` unless overridden with `slug`.

### Frontmatter Schema

```yaml
---
title: "Post title"
excerpt: "One- or two-sentence summary shown in listings, RSS, and social cards."
date: 2026-12-16
updatedDate: 2026-12-16      # optional
tags:
  - typescript
  - effect
lang: en                     # optional: "en" (default) | "it" (renders [IT] badge)
draft: false                 # optional: true hides post from listings, routes, and RSS
externalLink: https://...    # optional: links directly out with ↗ instead of generating /post/<slug>/
slug: custom-url-slug        # optional: lowercase kebab-case override
---
```

### Editorial Notes

- Use lowercase kebab-case tags (e.g. `functional-programming`, `type-level-programming`). Do not include Eleventy's legacy `post` or `italian` tags — set `lang: it` for Italian articles instead.
- A Table of Contents is rendered automatically for native posts containing 3 or more headings (`##`–`####`).
- Code fences are highlighted at build time with Shiki (`vitesse-light` / `vitesse-dark`) and include a zero-dependency Copy button.
- Before pushing to `release`, run `npm run verify` and confirm `dist/rss.xml` and `dist/sitemap-index.xml` build cleanly.
